/** Which program this is: version, commit and its date, written into the page by the build. */
const [version='',commit='',date='']=(document.querySelector<HTMLMetaElement>('meta[name="rf-version"]')?.content??'').split(' ');
export const PROGRAM={version,commit,date} as const;
/** For files: what made them, so that a result can be worked out again by the same program. */
/** The same for people: without the number of the commit. */
export const readable=(by:string)=>by.replace(/ \([0-9a-f]+\+?\)$/,'');
export const madeBy=`RF Studio ${version}${commit?` (${commit})`:''}`;
