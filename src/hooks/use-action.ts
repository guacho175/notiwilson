export function useAction<T extends (...args: never[]) => unknown>(action: T): T {
  return action;
}
