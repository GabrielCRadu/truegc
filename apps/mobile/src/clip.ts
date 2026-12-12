// The clip just filmed. Not passed as a route param: the router decodes "%40"
// and "%2F" in Expo Go cache paths, which breaks the file uri (no preview, no
// upload).
let current: string | null = null;

export const setClip = (uri: string) => {
  current = uri;
};
export const getClip = () => current;
