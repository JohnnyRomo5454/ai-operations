/** The little that the packages use of the place where they run: it is the same in a browser and in Node. */
declare function setTimeout(run: () => void, wait?: number): number;
declare function clearTimeout(timer: number | undefined): void;
declare function structuredClone<T>(value: T): T;
