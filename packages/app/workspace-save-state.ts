/** A local checkpoint is distinct from an exported file and from engineering history.
 * A storage generation belongs to the origin, while revision belongs to this session. */
export class WorkspaceSaveState {
 #generation:string|null=null;
 #revision:number|null=null;
 get generation(){return this.#generation;}
 get savedRevision(){return this.#revision;}
 isSaved(revision:number){return this.#revision===revision;}
 acknowledge(generation:string,revision:number){
  if(!generation||!Number.isSafeInteger(revision)||revision<0)throw Error('儲存確認格式錯誤');
  this.#generation=generation;this.#revision=revision;
 }
 /** Opening a file is not proof of a local save. Preserve CAS expectation. */
 invalidate(){this.#revision=null;}
 /** A recovered prior checkpoint is a dirty working copy, not the current save. */
 recover(expectedGeneration:string|null){if(expectedGeneration!==null&&!expectedGeneration)throw Error('儲存確認格式錯誤');this.#generation=expectedGeneration;this.#revision=null;}
}
