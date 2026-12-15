/**
 * journal-file controller
 *
 * POST /api/me/journal-files (multipart): velden "photos" (max. 10, JPG/PNG/
 * WebP/HEIC, max. 15 MB per foto) en "gpx" (max. 1, max. 10 MB). Antwoord:
 * { photos: [{ id, url, width, height }], gpx: { id, url } | null }.
 */

const FOLDER_NAME = 'dagboek';
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_PHOTOS = 10;
const MAX_GPX_BYTES = 10 * 1024 * 1024;

const toArray = (value: any): any[] => (Array.isArray(value) ? value : value ? [value] : []);

const getFolderId = async (): Promise<number | null> => {
  try {
    const existing = await strapi.db.query('plugin::upload.folder').findOne({
      where: { name: FOLDER_NAME, parent: null },
      select: ['id'],
    });
    if (existing?.id) return existing.id;
    const created = await strapi.plugin('upload').service('folder').create({ name: FOLDER_NAME, parent: null });
    return created?.id ?? null;
  } catch (error) {
    strapi.log.warn('[journal-file] mediamap "dagboek" kon niet aangemaakt worden', error);
    return null;
  }
};

const upload = async (files: any[], caption: string) => {
  if (!files.length) return [];
  const folderId = await getFolderId();
  const uploaded = await strapi
    .plugin('upload')
    .service('upload')
    .upload({
      data: {
        fileInfo: files.map((file, index) => ({
          name: file.originalFilename || file.name || `dagboek-${index + 1}`,
          caption,
          ...(folderId ? { folder: folderId } : {}),
        })),
      },
      files: files.length === 1 ? files[0] : files,
    });
  return toArray(uploaded);
};

export default {
  async upload(ctx) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized('Meld je aan.');

    const photos = toArray((ctx.request as any).files?.photos);
    const gpxFiles = toArray((ctx.request as any).files?.gpx);
    if (photos.length > MAX_PHOTOS) return ctx.badRequest(`Maximaal ${MAX_PHOTOS} foto's per keer.`);
    if (gpxFiles.length > 1) return ctx.badRequest('Eén GPX-bestand per keer.');
    for (const file of photos) {
      const type = file.mimetype || file.type;
      if (!IMAGE_TYPES.includes(type)) return ctx.badRequest('Enkel JPG-, PNG-, WebP- of HEIC-foto\'s.');
      if (Number(file.size) > MAX_IMAGE_BYTES) return ctx.badRequest('Een foto is te groot (max. 15 MB).');
    }
    for (const file of gpxFiles) {
      const name = String(file.originalFilename || file.name || '').toLowerCase();
      if (!name.endsWith('.gpx')) return ctx.badRequest('Enkel .gpx-bestanden.');
      if (Number(file.size) > MAX_GPX_BYTES) return ctx.badRequest('Het GPX-bestand is te groot (max. 10 MB).');
    }

    const caption = `dagboek:user:${user.id}`;
    const uploadedPhotos = await upload(photos, caption);
    const uploadedGpx = await upload(gpxFiles, caption);
    ctx.body = {
      photos: uploadedPhotos.map((file: any) => ({
        id: file.id,
        url: file.formats?.large?.url || file.url,
        thumb: file.formats?.small?.url || file.formats?.thumbnail?.url || file.url,
        width: file.width ?? null,
        height: file.height ?? null,
      })),
      gpx: uploadedGpx[0] ? { id: uploadedGpx[0].id, url: uploadedGpx[0].url } : null,
    };
  },
};
