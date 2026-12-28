'use strict';
(() => {
  const $ = selector => document.querySelector(selector);
  const menuButton = $('#menu-button'), menu = $('#menu'), diagram = $('#lightbox');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const title = document.title;
  let chinese = document.documentElement.lang === 'zh-CN';
  const tr = (en,zh) => chinese ? zh : en;
  const label = (element,text) => element.setAttribute('aria-label',text);
  function timecode(seconds) {
    const n = Math.max(0,Math.floor(seconds || 0));
    return Math.floor(n/60) + ':' + String(n%60).padStart(2,'0');
  }
  function updateSeek(input,time,length){
    if (!Number.isFinite(length) || length <= 0) return;
    if (Number(input.max) !== length) input.max = String(length);
    input.value = String(time);
    input.style.setProperty('--progress',(100*time/length).toFixed(2)+'%');
  }

  // Visibility can pause a movie temporarily. A viewer's own pause persists.
  const playback = new Map();
  function syncPlayback(){
    const full = document.fullscreenElement || $('.faux-full');
    for (const [video,state] of playback) {
      const visible = full ? full.contains(video) : state.visible;
      if (!visible || !state.wanted || document.hidden || diagram.open) video.pause();
      else if (video.paused) video.play().catch(state.render);
    }
  }
  function register(video,render){
    video.muted = true;
    const state = {visible:false,wanted:!reduced.matches,render};
    playback.set(video,state);
    for (const event of ['play','pause','ended','error']) video.addEventListener(event,render);
    return () => {
      state.wanted = video.paused;
      if (state.wanted) video.play().catch(render);
      else video.pause();
    };
  }
  function playIcon(button,video,name){
    const playing = !video.paused && !video.ended;
    button.querySelector('use').setAttribute('href',playing ? '#pause' : '#play');
    label(button,(playing ? tr('Pause ','暂停') : tr('Play ','播放')) + name);
  }

  // Keep the soundtrack out of the muted autoplay group.
  const overview = $('#overview-video'), overviewPlay = $('#overview-play');
  overview.controls = false;
  overviewPlay.hidden = false;
  overviewPlay.addEventListener('click', () => {
    overviewPlay.hidden = true;
    overview.controls = true;
    overview.focus({preventScroll:true});
    overview.play().catch(() => { overview.controls = true });
  });
  overview.addEventListener('play', () => {
    overviewPlay.hidden = true;
    overview.controls = true;
  });
  overview.addEventListener('ended', () => {
    overview.controls = false;
    overviewPlay.hidden = false;
    overview.load();
  });

  // Each film owns its sources, playback state and controls. No film switcher.
  function createPlayer(player){
    const video = player.querySelector('video');
    player.append($('#player-controls').content.cloneNode(true));
    const control = selector => player.querySelector(selector);
    const toggle = control('.toggle'), seek = control('.seek'), clock = control('.clock');
    const fullscreen = control('.fullscreen'), speed = control('.speed');
    const heading = document.getElementById(video.getAttribute('aria-labelledby'));
    let hideTimer;
    const isFull = () => document.fullscreenElement===player || player.classList.contains('faux-full');
    function render(){
      const name = heading.querySelector(chinese ? '.zh' : '.en').textContent;
      playIcon(toggle,video,name);
      player.classList.toggle('playing',!video.paused && !video.ended);
      label(seek,name+tr(' playback position','播放进度'));
      label(speed,name+tr(' playback speed ','播放速度 ')+speed.textContent);
      label(fullscreen,(isFull() ? tr('Exit full screen for ','退出全屏') : tr('Full screen for ','全屏观看'))+name);
      fullscreen.querySelector('use').setAttribute('href',isFull()?'#close':'#full');
    }
    const togglePlayback = register(video,render);
    function updateTime(){
      if (!Number.isFinite(video.duration)) return;
      updateSeek(seek,video.currentTime,video.duration);
      const time = timecode(video.currentTime)+' / '+timecode(video.duration);
      clock.textContent = time;
      seek.setAttribute('aria-valuetext',time);
    }
    function showControls(){
      player.classList.add('active');
      clearTimeout(hideTimer);
      hideTimer=setTimeout(()=>player.classList.remove('active'),2000);
    }
    function onFullChange(){render();showControls();syncPlayback()}
    async function toggleFull(){
      if (document.fullscreenElement) return document.exitFullscreen();
      if (player.classList.contains('faux-full')) player.classList.remove('faux-full');
      else if (player.requestFullscreen) {
        try { await player.requestFullscreen();return }
        catch { player.classList.add('faux-full') }
      } else if (video.webkitEnterFullscreen) {
        video.webkitEnterFullscreen();return;
      } else player.classList.add('faux-full');
      onFullChange();
    }
    for (const event of ['timeupdate','loadedmetadata','seeked']) video.addEventListener(event,updateTime);
    for (const event of ['pointermove','pointerdown','focusin','keydown']) player.addEventListener(event,showControls);
    player.addEventListener('pointerleave',()=>player.classList.remove('active'));
    for (const el of [video,toggle]) el.addEventListener('click',togglePlayback);
    seek.addEventListener('input',()=>{
      video.currentTime=Number(seek.value);
      updateTime();showControls();
    });
    const rates = [1,1.5,2,.5,.75];
    speed.addEventListener('click',()=>{
      video.playbackRate=rates[(rates.indexOf(video.playbackRate)+1)%rates.length];
      speed.textContent=video.playbackRate+'×';
      render();
    });
    fullscreen.addEventListener('click',toggleFull);
    document.addEventListener('fullscreenchange',()=>{
      render();
      if (isFull()) showControls();
    });
    player.addEventListener('keydown',event=>{
      if (event.target.closest('button,input')) return;
      const key = event.key.toLowerCase();
      if (key===' ' || key==='k') {event.preventDefault();togglePlayback()}
      if (key==='f') {event.preventDefault();toggleFull()}
      if (key==='arrowright' || key==='arrowleft'){
        event.preventDefault();
        video.currentTime=Math.max(0,video.currentTime+(key==='arrowright'?5:-5));
      }
    });
    video.addEventListener('error',()=>{
      player.classList.add('unavailable');
      video.controls=true;
    });
    player.tabIndex=0;
    video.controls=false;
    updateTime();
  }
  document.querySelectorAll('.player').forEach(createPlayer);
  if ('IntersectionObserver' in window){
    const visibility = new IntersectionObserver(entries=>{
      for (const {target,intersectionRatio} of entries) {
        const state = playback.get(target);
        state.visible = intersectionRatio >= .2;
        if (state.visible && !state.wanted && target.preload==='none') target.preload='metadata';
      }
      syncPlayback();
    },{threshold:[0,.2]});
    playback.forEach((_,video)=>visibility.observe(video));
  } else {
    playback.forEach(state=>state.visible=true);
    syncPlayback();
  }
  document.addEventListener('fullscreenchange',syncPlayback);
  document.addEventListener('visibilitychange',syncPlayback);
  reduced.addEventListener('change',()=>{
    playback.forEach(state=>state.wanted=!reduced.matches);
    syncPlayback();
  });

  function showMenu(open){
    menu.hidden=!open;
    menuButton.setAttribute('aria-expanded',String(open));
  }
  menuButton.addEventListener('click',()=>showMenu(menu.hidden));
  document.addEventListener('click',e=>{if(!menuButton.contains(e.target))showMenu(false)});
  document.addEventListener('focusin',e=>{if(!$('.explore').contains(e.target))showMenu(false)});
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape')return;
    if(!menu.hidden){showMenu(false);menuButton.focus()}
    $('.faux-full .fullscreen')?.click();
  });
  const methodImage=$('#method-image'), enlarged=$('#lightbox img');
  const englishDiagram=methodImage.getAttribute('src'), englishDescription=methodImage.alt;
  $('#zoom').addEventListener('click',()=>{
    enlarged.src=methodImage.src;
    enlarged.alt=methodImage.alt;
    diagram.showModal();
    enlarged.parentElement.scrollLeft=0;
    syncPlayback();
  });
  $('#dismiss').addEventListener('click',()=>diagram.close());
  diagram.addEventListener('click',e=>{if(e.target===diagram)diagram.close()});
  diagram.addEventListener('close',syncPlayback);

  outcomes.forEach(success=>{
    const dot=document.createElement('i');
    if(!success)dot.classList.add('miss');
    $('#trials').append(dot);
  });
  function translate(){
    document.documentElement.lang=chinese?'zh-CN':'en';
    document.title=tr(title,'V2W：基于权重空间编程的视觉引导精密灵巧操作');
    const imageSource=tr(englishDiagram,methodImage.dataset.zh);
    if(methodImage.getAttribute('src')!==imageSource)methodImage.src=imageSource;
    methodImage.alt=tr(englishDescription,'V2W 跟踪关键点，合成控制器的初始权重，再根据真机执行反馈更新权重。');
    label($('#language'),tr('切换到中文','Switch to English'));
    label(menuButton,tr('Explore','浏览主页'));
    label(overview,tr('V2W method overview in English','V2W 英文方法介绍视频'));
    label($('#trials'),tr('84 successful trials and 4 unsuccessful trials','84 次成功，4 次未完成'));
    label($('#zoom'),tr('Enlarge diagram','放大流程图'));
    label($('#dismiss'),tr('Close','关闭'));
    playback.forEach(state=>state.render());
  }
  $('#language').addEventListener('click',()=>{
    chinese=!chinese;translate();
    const url=new URL(location.href);
    if(chinese)url.searchParams.set('lang','zh');else url.searchParams.delete('lang');
    try{history.replaceState(null,'',url)}catch{}
  });
  translate();
})();
