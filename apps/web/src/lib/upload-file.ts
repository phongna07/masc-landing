/** Sends a file to a signed storage URL and reports how many bytes have been sent. fetch() cannot report this. */
export function uploadFile(url: string, file: File, mimeType: string, onProgress?: (sentBytes: number) => void) {
	return new Promise<void>((resolve, reject) => {
		const request = new XMLHttpRequest();
		request.open("PUT", url);
		request.setRequestHeader("Content-Type", mimeType);
		request.upload.onprogress = (event) => onProgress?.(Math.min(event.loaded, file.size));
		request.onload = () => {
			if (request.status < 200 || request.status >= 300) return reject(new Error("UPLOAD_FAILED"));
			onProgress?.(file.size);
			resolve();
		};
		request.onerror = request.onabort = request.ontimeout = () => reject(new Error("UPLOAD_FAILED"));
		request.send(file);
	});
}
