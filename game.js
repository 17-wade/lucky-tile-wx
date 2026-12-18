/**
 * 微信小游戏官方入口 (game.js) & 浏览器共用入口
 */
(function (root) {
  const isCommonJS = typeof require === 'function' && typeof module !== 'undefined';

  const platformMod = isCommonJS ? require('./js/platform.js') : root.MJPlatform;
  const audioMod = isCommonJS ? require('./js/audio.js') : root.MJAudio;
  const mjMod = isCommonJS ? require('./js/mahjong.js') : root.MJEngine;
  const renderMod = isCommonJS ? require('./js/render.js') : root.MJRender;
  const gameMod = isCommonJS ? require('./js/game.js') : root.MJGame;

  const platform = platformMod.createPlatform();
  gameMod.runGame({
    platform,
    audio: audioMod,
    mj: mjMod,
    render: renderMod
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
