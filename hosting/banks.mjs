// Used only inside the SharedWorker. Banks are immutable and loaded on demand.
export function readFileSync(url) {
  const request = new XMLHttpRequest();
  request.open('GET', url, false); request.send();
  if(request.status!==200) throw Error('題庫載入失敗：'+url);
  return request.responseText;
}
export default {readFileSync};
