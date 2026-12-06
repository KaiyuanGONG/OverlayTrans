/**
 * Node 25 and later ship their own localStorage and sessionStorage globals.
 * Without --localstorage-file they are undefined, and in Vitest they hide the
 * jsdom ones. Tests get a small in-memory Storage in that case.
 */
class MemoryStorage {
  private data = new Map<string, string>();

  get length(): number {
    return this.data.size;
  }

  clear(): void {
    this.data.clear();
  }

  getItem(key: string): string | null {
    return this.data.get(String(key)) ?? null;
  }

  key(index: number): string | null {
    return Array.from(this.data.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.data.delete(String(key));
  }

  setItem(key: string, value: string): void {
    this.data.set(String(key), String(value));
  }
}

function readGlobal(name: "localStorage" | "sessionStorage"): unknown {
  try {
    return (globalThis as Record<string, unknown>)[name];
  } catch {
    return undefined;
  }
}

for (const name of ["localStorage", "sessionStorage"] as const) {
  const current = readGlobal(name) as Partial<Storage> | undefined;
  if (current && typeof current.getItem === "function") continue;
  Object.defineProperty(globalThis, name, {
    value: new MemoryStorage() as unknown as Storage,
    configurable: true,
    writable: true,
  });
}
