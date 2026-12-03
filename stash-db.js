let stashDatabase;

function openStashDatabase() {
  return stashDatabase ??= new Promise((resolve,reject) => {
    const request = indexedDB.open('quickInsertStashAssets',1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('assets',{keyPath:['id','index']}).createIndex('collection','id');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch(error => {
    stashDatabase = undefined;
    throw error;
  });
}

async function stashTransaction(mode, operation) {
  const database = await openStashDatabase();
  return new Promise((resolve,reject) => {
    const transaction = database.transaction('assets',mode);
    let request;
    transaction.oncomplete = () => resolve(request?.result);
    transaction.onabort = () => reject(transaction.error ?? Error('暂存文件写入失败。'));
    request = operation(transaction.objectStore('assets'));
  });
}

function deleteStashAssets(id) {
  return stashTransaction('readwrite',store => {
    if (id === undefined) return store.clear();
    const cursor = store.index('collection').openKeyCursor(IDBKeyRange.only(id));
    cursor.onsuccess = () => {
      if (!cursor.result) return;
      store.delete(cursor.result.primaryKey);
      cursor.result.continue();
    };
  });
}

async function storeStashAsset(id,index,{data,mime,size}) {
  if (!Number.isSafeInteger(size) || size < 1 || size > STASH_ATTACHMENT_LIMIT ||
      typeof data !== 'string' || data.length !== Math.ceil(size / 3) * 4) {
    throw Error('暂存附件数据无效或超过容量。');
  }
  const binary = atob(data);
  if (binary.length !== size) throw Error('暂存附件数据不完整。');
  const chunks = [];
  for (let offset = 0; offset < size; offset += 262144) {
    chunks.push(Uint8Array.from(binary.slice(offset,offset+262144),char => char.charCodeAt(0)));
  }
  await stashTransaction('readwrite',store => store.put({id,index,blob:new Blob(chunks,{type:mime})}));
}

async function readStashAssetData(id,index) {
  const record = await stashTransaction('readonly',store => store.get([id,index]));
  if (!record) throw Error('本地暂存文件已失效，请重新复制。');
  return (await encodeStashResponse(new Response(record.blob),STASH_ATTACHMENT_LIMIT)).data;
}
