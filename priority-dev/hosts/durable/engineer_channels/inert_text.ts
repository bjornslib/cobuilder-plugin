/** Text that the engineer did not type, made inert: no `secret:` word and no `repo:` word of it can grant. */
export const inertText = (text: string): string => text.replace(/(secret|repo):/g, "$1 :");
