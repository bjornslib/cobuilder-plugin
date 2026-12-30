// The repo list of the Settings tab: a row with Remove for each repo, and a field that adds one. The list that the engineer changed stays over the
// reads of the state until a save of it. `onEdit` runs at each change.
import { element } from "./page_dom.js";

/** The plain `owner/name` that the config file takes. */
const REPO_NAME = /^[A-Za-z0-9][\w.-]*\/[A-Za-z0-9][\w.-]*$/;

const byId = (id) => document.getElementById(id);

export function mountRepoList(onEdit) {
	let listed = [];
	/** The list with the changes that are not saved, or undefined with none. */
	let edited;
	/** A bad file has no known list, so the page must not say that an empty one limits nothing. */
	let unknown = false;

	const current = () => edited ?? listed;

	function row(repo) {
		const item = element("li", "");
		const remove = element("button", "", "Remove");
		remove.type = "button";
		remove.addEventListener("click", () => change(current().filter((other) => other !== repo)));
		item.append(element("span", "", repo), remove);
		return item;
	}

	function draw() {
		byId("setting-repos").replaceChildren(...current().map(row));
		byId("setting-repos-empty").hidden = unknown || current().length > 0;
	}

	function change(next) {
		edited = next;
		draw();
		onEdit();
	}

	function add() {
		const field = byId("setting-repo-add");
		const name = field.value.trim();
		const good = REPO_NAME.test(name) && !/\.git$/i.test(name);
		byId("setting-repo-error").textContent = good ? "" : "Write the repo as owner/name.";
		field.classList.toggle("bad", !good);
		if (!good) return;
		field.value = "";
		// One repo once: letter case does not count.
		if (!current().some((repo) => repo.toLowerCase() === name.toLowerCase())) change([...current(), name]);
	}

	byId("setting-repo-add-button").addEventListener("click", add);
	byId("setting-repo-add").addEventListener("keydown", (event) => {
		if (event.key !== "Enter" || event.isComposing) return;
		// Enter in a field of a form would save the settings.
		event.preventDefault();
		add();
	});

	return {
		render(repos, badFile) {
			listed = repos;
			unknown = badFile;
			byId("setting-repos-source").textContent = "From the config file.";
			draw();
		},
		edit: () => edited,
		/** A save of `sent` went through. A change that was made while it ran stays. */
		saved(sent) {
			if (edited === sent) edited = undefined;
		},
	};
}
