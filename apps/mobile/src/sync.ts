import {ApiError,pull,submit,type Connection} from './api';
import {acceptSnapshot,getOps,mark} from './store';
import {today} from './model';
export type SyncState='synced'|'offline'|'reauthorize'|'conflict';
export async function sync(connection:Connection):Promise<SyncState> {
  let conflict=false;
  try {
    const ops=await getOps();
    for(const op of ops) {
      if(op.state==='sent')continue;
      if(op.state==='blocked'){conflict=true;break;}
      try {
        await submit(connection,op);
        await mark(op.id,'sent');
      } catch (err) {
        if(err instanceof ApiError && [400,404,409,422].includes(err.status)){
          await mark(op.id,'blocked',err.message);conflict=true;break;
        }
        throw err;
      }
    }
    const sent=(await getOps()).filter(op=>op.state==='sent').map(op=>op.id);
    const snapshot=await pull(connection,today());
    if(snapshot.user.id!==connection.user.id) return 'reauthorize';
    await acceptSnapshot(snapshot,sent);
    return conflict?'conflict':'synced';
  } catch(err) {
    return err instanceof ApiError&&[401,403].includes(err.status)?'reauthorize':'offline';
  }
}
