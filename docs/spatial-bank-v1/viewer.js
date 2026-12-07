// Embedded in the offline review page by pack-preview.mjs.
(() => {
const $=id=>document.getElementById(id), N=n=>Array.from({length:n},(_,i)=>i);
const bank=JSON.parse($('bank').textContent),levels={easy:'簡單',medium:'中度',hard:'困難'};
const state={game:0,level:'easy',index:0,az:45,el:35,reveal:false};
function reset(){state.az=45;state.el=bank[state.game].camera.elevationDegrees;state.reveal=false;}
function draw(){
 const list=bank[state.game].questions.filter(q=>q.difficulty===state.level),q=list[state.index],p=state.game===0;
 $('game').value=String(state.game);$('level').value=state.level;
 $('number').innerHTML=list.map((v,j)=>'<option value="'+j+'">'+v.id+'</option>').join('');$('number').value=state.index;
 $('frameLegend').hidden=!p;$('code').textContent=q.id;$('chip').textContent=levels[q.difficulty];$('ordinal').textContent=(state.index+1)+' / '+list.length;
 $('title').textContent=p?'哪個零件能補滿缺口？':'這個模型用了幾個方塊？';
 $('lead').textContent=p?'從六個零件中選一個。可以旋轉，不能翻成鏡像。':'每一柱都從底部堆實。看不全時可旋轉，再逐層計數。';
 const face='v'+(((state.az-45+360)%360)/90)+'-'+(((state.el-bank[state.game].camera.elevationDegrees+360)%360)/90);
 const root='../../public/spatial-bank/v1/'+bank[state.game].gameId+'/'+q.id+'/';
 const img=(file,alt)=>'<img src="'+root+file+'.png" alt="'+alt+'">';
 $('figure').innerHTML=img(face,q.id+' 題圖');$('az').textContent=state.az+'° / '+state.el+'°';
 $('opts').hidden=!p;$('countnote').hidden=p;
 if(p){$('pieces').innerHTML=q.choices.map(v=>'<div class="piece '+(state.reveal&&v.id===q.correctId?'chosen':'')+'"><b>'+v.id+'</b>'+img('piece-'+v.id,'零件 '+v.id)+'</div>').join('');}
 $('answer').hidden=!state.reveal;$('show').textContent=state.reveal?'收起答案':'揭曉答案';$('show').setAttribute('aria-expanded',String(state.reveal));
 if(state.reveal){
 $('ansTitle').textContent=p?'正確零件：'+q.correctId:'共 '+q.total+' 個方塊';
 $('explain').textContent=p?'金色是正確零件放回缺口後的位置，共 '+q.volume+' 格。':'從底層往上數：'+q.layers.join(' ＋ ')+' ＝ '+q.total+'。';
 $('solution').innerHTML=p?img('fit-'+face,'補合後的模型'):q.layers.map((v,i)=>'<span>第 '+(i+1)+' 層 <b>'+v+'</b></span>').join('');
 $('family').textContent=q.family;}
 $('prev').disabled=state.index===0;$('next').disabled=state.index===list.length-1;
}
['game','level','number'].forEach(id=>$(id).onchange=()=>{if(id==='game')state.game=Number($(id).value);if(id==='level')state.level=$(id).value;state.index=id==='number'?Number($(id).value):0;reset();draw();});
for(const [name,step] of [['prev',-1],['next',1]])$(name).onclick=()=>{state.index+=step;reset();draw();};
$('show').onclick=()=>{state.reveal=!state.reveal;draw();};
for(const [name,key,mul] of [['left','az',-1],['right','az',1],['up','el',1],['down','el',-1]])$(name).onclick=()=>{state[key]=(state[key]+360+90*mul)%360;draw();};
$('home').onclick=()=>{state.az=45;state.el=bank[state.game].camera.elevationDegrees;draw();};
reset();draw();
})();
