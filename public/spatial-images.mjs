// Coordinates are the existing four 90-degree controls; assets were authored offline.
export function spatialImagePath(id,az=45,el=35,kind='view'){
  const match=/^(C|P|CC-|SP-)(00[1-9]|0[1-9][0-9]|100)$/.exec(id);
  if (!match) throw Error('立體題號錯誤');
  const [,prefix,num]=match, reviewed=prefix.endsWith('-'), puzzle=prefix==='P'||prefix==='SP-';
  const dir=prefix==='SP-'?'P'+num:id;
  const turn=(angle,start)=>((Math.round((angle-start)/90)%4)+4)%4;
  const frame='v'+turn(az,45)+'-'+turn(el,reviewed?30:35);
  const file=kind==='view'?frame:kind==='fit'?'fit-'+frame:/^piece-[A-F]$/.test(kind)?kind:null;
  if(!file)throw Error('未知的立體題圖');
  return './spatial-bank/'+(reviewed?'v2':'v1')+'/'+(puzzle?'solid_puzzle':'cube_count')+'/'+dir+'/'+file+'.png';
}
export function spatialImage(id,az,el,kind='view',cls='cube-svg'){
  const img=document.createElement('img');img.className=cls+' spatial-bank-image';img.alt=(kind.startsWith('piece-')?'零件 '+kind.slice(-1):'立體題圖')+' '+id;
  img.src=spatialImagePath(id,az,el,kind);img.draggable=false;return img;
}
