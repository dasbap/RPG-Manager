export function npmInvocation(args, platform = process.platform, environment = process.env) {
  if (platform !== "win32") return { command: "npm", args };
  const safeArguments = args.map((argument) => {
    const value = String(argument);
    if (!/^[A-Za-z0-9_./:= \\()[\]{}.*+?^$|,;\\-]+$/.test(value)) {
      throw new Error("Argument npm invalide pour l'exécution Windows.");
    }
    return value.includes(" ") || /[^A-Za-z0-9_./:= -]/.test(value) ? `"${value}"` : value;
  });
  return {
    command: environment.ComSpec || environment.COMSPEC || "cmd.exe",
    args: ["/d", "/s", "/c", ["npm.cmd", ...safeArguments].join(" ")]
  };
}
