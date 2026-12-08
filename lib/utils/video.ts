function hasScheme(value: string): boolean {
    return /^[a-z][a-z0-9+.-]*:\/\//i.test(value);
}

/**
 * Playable URL for a Feature `video` property. ATAK writes the flat `url` of
 * RTSP & UDP aliases without a scheme, the scheme living on `connection`
 */
export function videoUrl(video?: {
    url?: string;
    connection?: {
        address?: string;
        protocol?: string;
        port?: number;
        path?: string;
    };
} | null): string | undefined {
    if (!video) return undefined;

    const url = (video.url || '').trim();
    if (hasScheme(url)) return url;

    const connection = video.connection;
    const address = (connection?.address || '').trim();
    const protocol = (connection?.protocol || '').trim().toLowerCase();

    // ATAK `raw` aliases carry the complete URL as the address
    if (hasScheme(address)) return address;
    if (!protocol || protocol === 'raw') return undefined;

    if (address) {
        const port = Number(connection?.port) > 0 ? `:${connection?.port}` : '';
        const path = (connection?.path || '').trim();
        const sep = !path || /^[/?]/.test(path) ? '' : '/';

        return `${protocol}://${address}${port}${sep}${path}`;
    }

    return url ? `${protocol}://${url}` : undefined;
}
