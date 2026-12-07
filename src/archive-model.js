const safeFileTypes = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', tif: 'image/tiff', tiff: 'image/tiff',
};
const archiveFileLimit = 10 * 1024 * 1024;
const archiveRoomLimit = 60 * 1024 * 1024;
const archiveLegLimit = 20;

const archiveMime = name => {
  const extension = name.split('.').at(-1).toLowerCase();
  return Object.hasOwn(safeFileTypes, extension) ? safeFileTypes[extension] : null;
};

function canUseFlightArchive(type, role) {
  return role === 'ground' || fleet[type].flight.some(member => member.id === role);
}
