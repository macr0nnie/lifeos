/** A folder view is not a permissions boundary. The original path still identifies every file. */
export const withinFolder = (path: string, folder: string): boolean => !folder || path === folder || path.startsWith(folder + '/');
