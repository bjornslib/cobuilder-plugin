import { describe, expect, it } from "vitest";
import { loadRepoFromLink, loadRepoOf } from "../test_support/repo_workspace_modules.ts";

// Slice 27, A job starts from a repo: repoOf reads the first `repo:owner/name` token of a goal or a task. A token is a whole word of the text.

describe("repoOf", () => {
	it("reads owner and name from a repo token in the middle of a goal", async () => {
		const repoOf = await loadRepoOf();
		expect(repoOf("Fix the failing build in repo:acme/app before Friday")).toEqual({ owner: "acme", name: "app" });
	});

	it("drops a .git suffix from the name", async () => {
		const repoOf = await loadRepoOf();
		expect(repoOf("Work in repo:acme/app.git")).toEqual({ owner: "acme", name: "app" });
	});

	it("keeps dots, dashes, and underscores inside the owner and the name", async () => {
		const repoOf = await loadRepoOf();
		expect(repoOf("repo:my-org_1.x/my.repo-2")).toEqual({ owner: "my-org_1.x", name: "my.repo-2" });
	});

	it("reads the first repo token when a goal names two", async () => {
		const repoOf = await loadRepoOf();
		expect(repoOf("Compare repo:acme/app with repo:acme/lib")).toEqual({ owner: "acme", name: "app" });
	});

	it("gives undefined for a text with no repo token", async () => {
		const repoOf = await loadRepoOf();
		expect(repoOf("Make the reader tests pass.")).toBeUndefined();
		expect(repoOf("")).toBeUndefined();
	});

	it("gives undefined when the owner or the name is missing", async () => {
		const repoOf = await loadRepoOf();
		for (const text of ["repo:acme", "repo:acme/", "repo:/app", "repo:"]) expect(repoOf(text), text).toBeUndefined();
	});

	it("gives undefined for a dot-dot part, an empty name after the .git suffix, or an extra path part", async () => {
		const repoOf = await loadRepoOf();
		for (const text of ["repo:../app", "repo:acme/..", "repo:acme/.git", "repo:acme/app/extra"]) expect(repoOf(text), text).toBeUndefined();
	});

	it("gives undefined for an owner or a name that starts with a dash or a dot", async () => {
		const repoOf = await loadRepoOf();
		for (const text of ["repo:-acme/app", "repo:.acme/app", "repo:acme/-app"]) expect(repoOf(text), text).toBeUndefined();
	});

	it("needs a whole token: a word that ends in repo does not name a repo", async () => {
		const repoOf = await loadRepoOf();
		expect(repoOf("myrepo:acme/app")).toBeUndefined();
	});
});

// Slice 34, A GitHub link of a mapped repo is enough (ADR-0066): repoFromLink reads the `repo` of a start.
describe("repoFromLink", () => {
	it.each([
		"acme/app",
		"https://github.com/acme/app",
		"https://github.com/acme/app/",
		"https://github.com/acme/app.git",
		"https://github.com/acme/app/tree/main",
		"https://github.com/acme/app/tree/feature/login",
		"git@github.com:acme/app",
		"git@github.com:acme/app.git",
		"ssh://git@github.com/acme/app.git",
	])("reads owner and name from %s", async (text) => {
		const repoFromLink = await loadRepoFromLink();
		expect(repoFromLink(text)).toEqual({ owner: "acme", name: "app" });
	});

	it("reads a link in any letter case", async () => {
		const repoFromLink = await loadRepoFromLink();
		const repo = repoFromLink("HTTPS://GitHub.com/Acme/App");
		expect(`${repo?.owner}/${repo?.name}`.toLowerCase()).toBe("acme/app");
	});

	it.each([
		"https://gitlab.com/acme/app",
		"https://github.com.evil.example/acme/app",
		"https://evilgithub.com/acme/app",
		"https://evil.example/github.com/acme/app",
		"https://github.com@evil.example/acme/app",
		"git@evil.example:acme/app",
		"https://github.com/acme",
		"https://github.com/../app",
		"acme",
		"acme/app/extra",
		"acme/..",
		"-acme/app",
		"acme/app and more",
		"",
	])("gives undefined for %j", async (text) => {
		const repoFromLink = await loadRepoFromLink();
		expect(repoFromLink(text)).toBeUndefined();
	});
});

describe("repoFromLink, each link into a repo", () => {
	it.each([
		"github.com/acme/app",
		"www.github.com/acme/app",
		"https://www.github.com/acme/app",
		"GitHub.com/acme/app.git",
		"https://github.com/acme/app/pull/12",
		"https://github.com/acme/app/blob/main/a.ts",
		"https://github.com/acme/app/issues/3",
		"github.com/acme/app/tree/x",
		"https://github.com/acme/app#readme",
		"https://github.com/acme/app?tab=readme",
		"https://github.com/acme/app/?tab=readme#top",
	])("reads owner and name from %s", async (text) => {
		const repoFromLink = await loadRepoFromLink();
		const repo = repoFromLink(text);
		expect(`${repo?.owner}/${repo?.name}`).toBe("acme/app");
	});

	it.each(["gitlab.com/acme/app", "notgithub.com/acme/app", "github.com.evil.io/acme/app", "www.github.com.evil.io/acme/app", "evil.io/github.com/acme/app", "evilwww.github.com/acme/app"])("gives undefined for %j", async (text) => {
		const repoFromLink = await loadRepoFromLink();
		expect(repoFromLink(text)).toBeUndefined();
	});
});
