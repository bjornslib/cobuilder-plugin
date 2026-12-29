// One steer as a lead gets it (epic E0 design, "Roles"): a line that only the host writes, which holds the id of the steer, then the text.
export const ROLE_LINE = /^From your orchestrator\b[^\n]*\(steer ([^()\s]+)\):\n/;

export const steerIdOf = (message: string) => ROLE_LINE.exec(message)?.[1];

/** The message without the line of the host. A message with no such line comes back as it is. */
export const steerTextOf = (message: string) => message.replace(ROLE_LINE, "");
