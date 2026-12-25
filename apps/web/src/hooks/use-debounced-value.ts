import { useEffect, useState } from "react";

/** Follows a value once it stops changing, so typing does not start a request for every letter. */
export function useDebouncedValue<T>(value: T, delay = 300) {
	const [debounced, setDebounced] = useState(value);
	useEffect(() => {
		const timer = setTimeout(() => setDebounced(value), delay);
		return () => clearTimeout(timer);
	}, [value, delay]);
	return debounced;
}
