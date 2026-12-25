const units = ["KB", "MB", "GB"];

/** A file size people can read, such as "12.4 MB" or "12,4 MB". */
export function formatFileSize(bytes: number, locale: string) {
	if (bytes < 1024) return `${bytes} B`;
	const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length);
	return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(bytes / 1024 ** exponent)} ${units[exponent - 1]}`;
}
