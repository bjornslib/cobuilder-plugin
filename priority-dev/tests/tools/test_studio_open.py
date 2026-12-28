"""The laptop command that opens the studio page, with fake ssh, lightning and curl on the PATH."""

import threading
from http.server import ThreadingHTTPServer
from pathlib import Path

import pytest
from studio_open_support import TOKEN, Page, Studio, finish, output_until, printed


@pytest.fixture
def studio(tmp_path: Path):
    studio = Studio(tmp_path)
    yield studio
    studio.stop()


def test_opens_the_page_of_a_running_studio_and_stays_while_the_tunnel_lives(studio):
    studio.config["curl_fails"] = 3
    process = studio.start()
    output_until(process, studio.address())
    assert process.poll() is None

    [tunnel] = studio.tunnels()
    assert "ExitOnForwardFailure=yes" in tunnel["options"]["-o"]
    [forward] = tunnel["options"]["-L"]
    host, port, target = forward.split(":", 2)
    assert (host, port) == ("127.0.0.1", str(studio.port))
    assert Path(target).is_absolute() and Path(target).resolve() == studio.socket_path()
    # the host had answered on the studio before the tunnel was made
    assert [call["ready"] for call in studio.calls("curl", side="studio")] == [False, False, False, True]
    assert [call for call in studio.calls("lightning") if call["args"][:2] == ["studio", "start"]] == []

    assert not any(TOKEN in argument for argument in studio.all_arguments())
    assert {call["prog"] for call in studio.calls()} <= {"ssh", "curl", "lightning", "open"}
    assert not any("telegram" in argument.lower() for argument in studio.all_arguments())

    studio.end.send()
    finish(process)


def test_prints_the_address_only_when_the_tunnel_carries_the_page(studio):
    studio.config["gated"] = True
    process = studio.start()
    # the tunnel is not yet open, and one look through it has failed
    assert sorted([studio.events.line(), studio.events.line()]) == ["refused", "tunnel"]
    assert "token=" not in printed(process)
    studio.open.send()
    assert studio.events.line() == "listening"
    studio.go.send()
    output_until(process, studio.address())
    studio.end.send()
    finish(process)


@pytest.mark.parametrize("statuses", [["stopped"], ["stopping", "stopping", "stopped"]], ids=["stopped", "stopping"])
def test_starts_a_studio_that_does_not_run_after_it_has_stopped(studio, statuses):
    studio.config["statuses"] = statuses
    output_until(studio.start(), studio.address())
    calls = studio.calls("lightning")
    [at] = [n for n, call in enumerate(calls) if call["args"][:2] == ["studio", "start"]]
    assert calls[at - 1]["status"] == "stopped"
    assert "agencheck-voice" in calls[at]["args"]
    assert {call["team"] for call in calls} == {"language-model"}


def test_waits_until_ssh_answers(studio):
    studio.config["ssh_refused"] = 3
    output_until(studio.start(), studio.address())


def test_takes_machine_studio_and_teamspace_from_the_environment(studio):
    studio.config["statuses"] = ["stopped"]
    process = studio.start(PRIORITY_MACHINE="box", PRIORITY_STUDIO="my-studio", LIGHTNING_TEAMSPACE="my-team")
    output_until(process, studio.address())
    assert {call["destination"] for call in studio.calls("ssh")} == {"box"}
    assert all("my-studio" in call["args"] and call["team"] == "my-team" for call in studio.calls("lightning"))


def test_a_refused_forward_of_the_default_port_fails_and_prints_no_address(studio):
    studio.config.update(forward="refused", offline=True)
    done = finish(studio.start(PRIORITY_PAGE_PORT=None))
    assert done.returncode != 0
    assert "token=" not in done.stdout + done.stderr
    assert [call["options"]["-L"][0].split(":")[:2] for call in studio.tunnels()] == [["127.0.0.1", "62600"]]
    assert {call["destination"] for call in studio.calls("ssh")} == {"lightning"}
    lightning = studio.calls("lightning")
    assert lightning and all("agencheck-voice" in c["args"] and c["team"] == "language-model" for c in lightning)


def test_a_port_that_another_program_holds_gets_no_token(studio):
    other = ThreadingHTTPServer(("127.0.0.1", studio.port), Page)
    threading.Thread(target=other.serve_forever, daemon=True).start()
    try:
        done = finish(studio.start())
    finally:
        other.shutdown()
        other.server_close()
    assert done.returncode != 0
    assert "token=" not in done.stdout + done.stderr


def test_leaves_a_studio_with_host_off_as_it_is_and_says_how_to_remove_the_file(studio):
    (studio.state / "host.off").write_text("")
    before = {path: path.read_bytes() for path in studio.root.rglob("*") if path.is_file()}
    done = finish(studio.start())
    assert done.returncode != 0
    message = done.stdout + done.stderr
    assert any("rm " in line and "state/host.off" in line for line in message.splitlines()), message
    assert "token=" not in message
    assert studio.tunnels() == []
    assert {path: path.read_bytes() for path in studio.root.rglob("*") if path.is_file()} == before


def test_gives_up_on_a_host_that_never_answers(studio):
    studio.config["curl_fails"] = 10**9
    done = finish(studio.start())
    assert done.returncode != 0
    assert "token=" not in done.stdout + done.stderr
    assert studio.tunnels() == []
