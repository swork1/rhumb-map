/** The time for movement, fades and animation. A page can stop it. */
export function now(): number;
export function setNow(ms: number): void;
export function restoreNow(): void;
export function isTimeFrozen(): boolean;
