import { Connection, localDaemon, sshConnection } from "@earendil-works/pi-env";

/** A local connection whose `close` can be awaited. */
class ClosingConnection extends Connection {
	async close(): Promise<void> {
		super.close();
	}
}

/**
 * A connection to the local daemon. `env -i` comes first, so no variable of this process reaches the daemon:
 * only the four named ones do.
 */
export function localConnection(o: { home: string; path: string; locale: string }): ClosingConnection {
	return new ClosingConnection({
		command: ["env", "-i", `HOME=${o.home}`, `PATH=${o.path}`, `LANG=${o.locale}`, `LC_ALL=${o.locale}`, localDaemon()],
	});
}

/** A connection to the daemon on `host`. The `~/.ssh/config` entry of the host supplies the user. */
export function sshConnectionTo(o: { host: string; knownHostsFile: string }): Connection {
	return sshConnection({ host: o.host, knownHostsFile: o.knownHostsFile, hostKeyAlias: `pi-env-${o.host}` }).connection;
}
