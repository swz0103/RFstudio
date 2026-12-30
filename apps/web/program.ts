/** Which program this is: version, commit and its date, written into the page by the build. */
const [version='',commit='',date='']=(document.querySelector<HTMLMetaElement>('meta[name="rf-version"]')?.content??'').split(' ');
export const PROGRAM={version,commit,date} as const;
/** For files: what made them, so that a result can be worked out again by the same program. */
export const madeBy=`RF Studio ${version}${commit?` (${commit})`:''}`;
