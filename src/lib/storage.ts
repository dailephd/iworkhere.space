export interface StorageAdapter {
    get<T>(key: string): T | null
    read(key: string): unknown
    set<T>(key: string, value: T): boolean
    remove(key: string): void
}

function isClient(): boolean {
    return typeof window !== "undefined"
}

function createLocalStorageAdapter(): StorageAdapter {
    function read(key: string): unknown {
        if (!isClient()) return undefined
        try {
            const raw = localStorage.getItem(key)
            return raw === null ? null : JSON.parse(raw) ?? undefined
        } catch {
            return undefined
        }
    }

    return {
        get<T>(key: string): T | null {
            const value = read(key)
            return value === undefined ? null : value as T | null
        },

        read,

        set<T>(key: string, value: T): boolean {
            if (!isClient()) return false
            try {
                localStorage.setItem(key, JSON.stringify(value))
                return true
            } catch {
                return false
            }
        },

        remove(key: string): void {
            if (!isClient()) return
            try {
                localStorage.removeItem(key)
            } catch {
                // Storage unavailable
            }
        },
    }
}

export const storage: StorageAdapter = createLocalStorageAdapter()
