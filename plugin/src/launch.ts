// Use the same shell-safe command in the installed skill and optional worker feedback.
export const version = "0.4.0";
export function launchCommand(
	executable: string,
	module: string,
	electron: boolean,
) {
	const quote = (s: string) => {
		if (/[\r\n`]/.test(s)) throw Error("Unsupported path");
		return `'${s.replaceAll("'", "'\\''")}'`;
	};
	return (
		(electron ? "ELECTRON_RUN_AS_NODE=1 " : "") +
		quote(executable) +
		" " +
		quote(module)
	);
}
