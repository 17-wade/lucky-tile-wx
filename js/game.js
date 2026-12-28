/**
 * 《饭饭碰碰屋》主引擎
 * 支持沈阳 / 辽阳 / 四川三大玩法，听牌番数实时计算、杠牌、定缺、血战到底与智能托管
 */
(function (root) {
  const SAVE_KEY = 'lucky_tile_wx_save_v2';
  const INITIAL_BEANS = 2000;
  const ROUND_OPTIONS = [1, 4, 8, 12];

  const AI_PROFILES = [
    { name: '露露', avatar: '🐰', style: 'tsundere', counterPrank: 'tomato', counterGift: 'heart', retaliateMsg: '哼，敢砸我？接招吧！🍅', giftMsg: '谢谢送花~ 回你个比心💖' },
    { name: '小柴', avatar: '🐶', style: 'vengeful', counterPrank: 'egg', counterGift: 'rose', retaliateMsg: '来而不往非礼也！还你个鸡蛋🥚', giftMsg: '老板大气！送你朵花🌹' },
    { name: '橘猫', avatar: '🐱', style: 'bold', counterPrank: 'freeze', counterGift: 'firecracker', retaliateMsg: '敢惹橘座？把你冻住冷静下🧊', giftMsg: '喜庆！放串鞭炮庆祝🧨' }
  ];

  const THROW_PROPS = [
    { id: 'rose', icon: '🌹', label: '送玫瑰', cost: 10, kind: 'gift', colors: ['#fb7185', '#f43f5e', '#fbcfe8'], reply: '谢谢送花~ 🌹', hitTag: '🌹 魅力+1!' },
    { id: 'egg', icon: '🥚', label: '砸鸡蛋', cost: 10, kind: 'prank', colors: ['#facc15', '#fef08a', '#fffbeb'], reply: '哎呀谁砸我! 🍳', hitTag: '🍳 啪叽!' },
    { id: 'tomato', icon: '🍅', label: '扔番茄', cost: 10, kind: 'prank', colors: ['#ef4444', '#dc2626', '#fca5a5'], reply: '哼，下把必胡! 💢', hitTag: '🍅 啪叽!' },
    { id: 'heart', icon: '❤️', label: '发比心', cost: 10, kind: 'gift', colors: ['#f472b6', '#fde047', '#fbcfe8'], reply: '收到比心~ ✨', hitTag: '💖 比心!' },
    { id: 'alarm', icon: '⏰', label: '催牌闹钟', cost: 20, kind: 'prank', colors: ['#f59e0b', '#fde047', '#fb923c'], reply: '别催啦正在算听牌! ⏰', hitTag: '⏰ 快出牌呀!' },
    { id: 'freeze', icon: '🧊', label: '冰冻块', cost: 20, kind: 'prank', colors: ['#38bdf8', '#bae6fd', '#e0f2fe'], reply: '好冷！谁把我冻住了🥶', hitTag: '🧊 冻住3秒!' },
    { id: 'firecracker', icon: '🧨', label: '放鞭炮', cost: 20, kind: 'gift', colors: ['#ef4444', '#fde047', '#fb923c'], reply: '噼里啪啦好喜庆! 🧨', hitTag: '🧨 噼里啪啦!' }
  ];

  // 包厢场次档位（台费 + 底分倍率，让积分真正流通起来！）
  const ROOM_TIERS = [
    { id: 'casual', name: '🍵 休闲场', short: '休闲1倍', mult: 1, fee: 0, minBeans: 0, accent: '#34d399', desc: '1倍底分 · 免台费' },
    { id: 'happy', name: '🔥 欢乐场', short: '欢乐2倍', mult: 2, fee: 80, minBeans: 200, accent: '#fbbf24', desc: '2倍底分 · 台费80分' },
    { id: 'master', name: '👑 雀神场', short: '雀神5倍', mult: 5, fee: 200, minBeans: 600, accent: '#fb7185', desc: '5倍底分 · 台费200分' }
  ];

  // 快速匹配等待上限（超过5秒少人则自动补位AI）与掉线超时自动托管时长
  const MATCHMAKING_AI_WAIT_SEC = 5.0;
  const TURN_TIMEOUT_SEC = 20;
  const CLAIM_TIMEOUT_SEC = 15;

  const QUICK_CHATS = [
    { id: 'chat_hurry', short: '⏰ 快出牌，花都谢啦！', text: '快点儿出牌吧，花儿都谢啦！' },
    { id: 'chat_ting', short: '🔥 别点炮，我听大牌啦！', text: '可别点炮啊，我这把听大牌啦！' },
    { id: 'chat_thx', short: '🤣 感谢老板送的大炮！', text: '哎呀妈呀，感谢老板送的大炮！' },
    { id: 'chat_confused', short: '😵 这牌咋打，整不会啦！', text: '这手牌咋整啊，给我也整不会啦！' },
    { id: 'chat_egg', short: '🥚 再砸鸡蛋我可真胡啦！', text: '再砸我鸡蛋，我可真自摸胡啦！' },
    { id: 'chat_nice', short: '👏 这牌打得真地道！', text: '这牌打得真地道，老佩服你啦！' },
    { id: 'chat_lucky', short: '✨ 今儿手气挡不住！', text: '今儿手气太旺啦，根本挡不住！' },
    { id: 'chat_rematch', short: '🀄 别走，再来一圈！', text: '别着急走啊，一会儿咱再来一圈！' }
  ];

  const HAND_CODEX = [
    { id: 'qingyise', icon: '🐉', name: '清一色', reward: 100, desc: '一门花色成胡（贾家湾可含字）' },
    { id: 'piao', icon: '🔥', name: '飘胡 / 碰碰胡', reward: 80, desc: '全刻子/碰杠霸气胡牌' },
    { id: 'qidui', icon: '💎', name: '七小对', reward: 80, desc: '七组对子精妙胡牌' },
    { id: 'longqidui', icon: '👑', name: '龙七对', reward: 150, desc: '带四张相同的豪华七对' },
    { id: 'gangkai', icon: '🌸', name: '杠上开花', reward: 120, desc: '开杠补牌瞬间自摸胡牌' },
    { id: 'shoubayi', icon: '🎯', name: '手把一 / 金钩钓', reward: 100, desc: '四副副露手剩单张绝杀' },
    { id: 'manbao', icon: '🧧', name: '辽阳满宝', reward: 150, desc: '辽阳胡后翻宝命中3张及以上' },
    { id: 'sicha_dageda', icon: '⚡', name: '三岔四岔 / 大哥大', reward: 100, desc: '三横四横或中发白大哥大胡牌' }
  ];

  // 零氪免费积分获取渠道（每日签到 / 破产救济金 / 每日任务 / 免费幸运转盘）
  const SIGNIN_REWARDS = [300, 400, 500, 600, 800, 1000, 1888];
  const DAILY_BAILOUT_LIMIT = 3;
  const BAILOUT_AMOUNT = 1000;
  const BAILOUT_THRESHOLD = 200;
  const EMERGENCY_STIPEND = 300;
  const DAILY_WHEEL_LIMIT = 3;
  const DAILY_PAID_WHEEL_LIMIT = 5;
  const WHEEL_EXTRA_COST = 150;

  const DAILY_TASKS = [
    { id: 'play_1', icon: '🀄', title: '完成 1 局麻将对局', target: 1, reward: 200 },
    { id: 'win_1', icon: '🎉', title: '赢得 1 次胡牌胜利', target: 1, reward: 300 },
    { id: 'meld_2', icon: '⚡', title: '吃牌 / 碰牌 / 杠牌 2 次', target: 2, reward: 200 },
    { id: 'social_1', icon: '🎭', title: '发送 1 次语音喊话或互动道具', target: 1, reward: 150 }
  ];

  const WHEEL_SLICES = [
    { pts: 100, label: '+100', color: '#334155' },
    { pts: 300, label: '+300', color: '#0f766e' },
    { pts: 150, label: '+150', color: '#475569' },
    { pts: 500, label: '+500', color: '#b45309' },
    { pts: 200, label: '+200', color: '#1d4ed8' },
    { pts: 888, label: '+888', color: '#be185d' },
    { pts: 280, label: '+280', color: '#0e7490' },
    { pts: 1200, label: '💎1200', color: '#dc2626' }
  ];

  function getTodayKey() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function runGame(deps) {
    const { platform, cloud, audio, mj, render } = deps;
    const ctx = platform.canvas.getContext('2d');
    const W = platform.logicalW;
    const H = platform.logicalH;

    let save = platform.getStorage(SAVE_KEY) || {
      beans: INITIAL_BEANS,
      stars: 5,
      wins: 0,
      skin: 'emerald',
      ruleset: 'shenyang',
      matchRounds: 4,
      economyV3: true,
      muted: false,
      bgm: 'guzheng',
      voiceStyle: 'sweet'
    };
    if (!save.economyV3) {
      save.beans = Math.max(Number(save.beans) || 0, INITIAL_BEANS);
      save.economyV3 = true;
    }
    if (!ROUND_OPTIONS.includes(save.matchRounds)) save.matchRounds = 4;
    if (save.ruleset === 'xiyangtai') save.ruleset = 'jiajiawan';
    if (!mj.RULESETS[save.ruleset]) save.ruleset = 'shenyang';
    if (!save.bgm) save.bgm = 'guzheng';
    if (!save.voiceStyle) save.voiceStyle = 'sweet';
    if (!Array.isArray(save.friends)) save.friends = [];
    if (!save.tileBack) save.tileBack = 'auto';
    if (!save.winFx) save.winFx = 'classic';
    if (!Array.isArray(save.ownedSkins)) save.ownedSkins = ['emerald', 'sakura', 'starlight'];
    if (!Array.isArray(save.ownedTileBacks)) save.ownedTileBacks = ['auto', 'jade'];
    if (!Array.isArray(save.ownedWinFx)) save.ownedWinFx = ['classic'];
    if (!save.codex || typeof save.codex !== 'object') save.codex = {};
    if (!save.roomTier || !ROOM_TIERS.some((t) => t.id === save.roomTier)) save.roomTier = 'happy';
    if (!save.welfare || typeof save.welfare !== 'object') {
      save.welfare = {
        date: getTodayKey(),
        signedToday: false,
        signInStreak: 0,
        bailoutUsed: 0,
        wheelSpinsUsed: 0,
        inviteRewardClaimed: false,
        tasks: {},
        claimedTasks: {}
      };
    }

    function ensureDailyWelfare() {
      const today = getTodayKey();
      if (!save.welfare || save.welfare.date !== today) {
        const prevStreak = (save.welfare && save.welfare.signInStreak) || 0;
        const resetStreak = prevStreak >= 7 ? 0 : prevStreak;
        save.welfare = {
          date: today,
          signedToday: false,
          signInStreak: resetStreak,
          bailoutUsed: 0,
          wheelSpinsUsed: 0,
          inviteRewardClaimed: false,
          tasks: {},
          claimedTasks: {}
        };
        persist();
      }
      if (!save.welfare.tasks) save.welfare.tasks = {};
      if (!save.welfare.claimedTasks) save.welfare.claimedTasks = {};
      return save.welfare;
    }
    const cloudProfInit = cloud && typeof cloud.getLocalProfile === 'function' ? cloud.getLocalProfile() : null;
    if (!save.profile || typeof save.profile !== 'object') {
      const randShort = String(100000 + Math.floor(Math.random() * 900000));
      save.profile = {
        id: (cloudProfInit && cloudProfInit.id) || `local_${randShort}`,
        shortId: (cloudProfInit && cloudProfInit.shortId) || randShort,
        name: (cloudProfInit && cloudProfInit.name) || `游客${randShort.slice(-4)}`,
        avatar: (cloudProfInit && cloudProfInit.avatar) || '🦊',
        avatarUrl: (cloudProfInit && cloudProfInit.avatarUrl) || '',
        wxLoggedIn: Boolean(cloudProfInit && cloudProfInit.wxLoggedIn),
        customName: Boolean(cloudProfInit && cloudProfInit.customName)
      };
    } else if (cloudProfInit) {
      if (!save.profile.id) save.profile.id = cloudProfInit.id;
      if (!save.profile.shortId) save.profile.shortId = cloudProfInit.shortId;
      if (!save.profile.name) save.profile.name = cloudProfInit.name;
      if (!save.profile.avatar) save.profile.avatar = cloudProfInit.avatar;
      if (cloudProfInit.wxLoggedIn && !save.profile.wxLoggedIn) {
        save.profile.wxLoggedIn = true;
        if (cloudProfInit.avatarUrl) save.profile.avatarUrl = cloudProfInit.avatarUrl;
      }
    }
    audio.setMuted(Boolean(save.muted));
    if (typeof audio.setBgm === 'function') audio.setBgm(save.bgm);
    if (typeof audio.setVoiceStyle === 'function') audio.setVoiceStyle(save.voiceStyle);

    // 微信右上角胶囊安全区（避免按钮被微信原生胶囊遮挡）
    const hasCapsule = Boolean(platform.capsule);
    const capsuleSafeRight = hasCapsule
      ? Math.min(W - 14, Math.floor(platform.capsule.left) - 10)
      : W - 14;
    const capsuleSafeTopY = hasCapsule
      ? Math.max(14, Math.ceil(platform.capsule.bottom) + 8)
      : 14;

    let screen = 'menu'; // 'menu' | 'duo_lobby' | 'playing' | 'round_end' | 'match_end'
    let mode = 'duo'; // 'duo' | 'quad'
    let nextDealerIdx = -1;
    let showRulesModal = false;
    let showFriendsModal = false;
    let showShopModal = false;
    let showSettingsModal = false;
    let showWelfareModal = false;
    let showBailoutModal = false;
    let matchmaking = null;       // 快速匹配队列状态（超5秒自动补位AI）
    let welfareTab = 'signin';    // 'signin' | 'tasks' | 'wheel'
    let wheelState = {
      angle: 0,
      spinning: false,
      startAngle: 0,
      targetAngle: 0,
      t: 0,
      dur: 3.1,
      prizeIdx: 0,
      lastPrizeText: ''
    };
    let shopTab = 'shop';         // 'shop' | 'codex'
    let rulesTab = save.ruleset;
    let rulesPage = 0;
    let match = null;
    let round = null;
    let inviteRoom = null;
    let cloudStateVersion = 0;
    let lastProcessedActionSeq = 0;
    let lastAppliedStateVersion = 0;
    let lastSyncedEventId = 0;
    let guestPendingAction = false;
    let guestPendingTimer = 0;
    let lastOptimisticDiscard = null;
    let buttons = [];
    const particles = [];
    const floatTexts = [];
    const flyingProps = [];
    const propImpacts = [];
    const aiRetaliationQueue = [];
    const frozenTimers = {};      // seatIdx -> remaining freeze seconds
    let winCinematic = null;      // 大牌胡牌全屏高光特效状态
    let screenShake = 0;          // 屏幕微震动计时
    let selectedThrowProp = null; // 4人模式下先点道具后选目标（支持连续点击连击）
    let propTargetSeat = -1;      // 4人模式下先点对手头像后选道具（支持连续点击连击）
    let propCombo = { toSeat: -1, propId: null, count: 0, timer: 0 };
    let uiToolsOpen = false;      // 右上角折叠工具菜单
    let uiRulesOpen = false;      // 左上角折叠门槛/鸡牌详情
    let uiPropsOpen = false;      // 右下角折叠互动道具栏
    let uiChatOpen = false;       // 右下角折叠东北话快捷喊话栏
    let uiTingExpandOpen = false; // 展开查看全部可胡牌与番数
    let friendsTab = 'game';      // 'game' | 'wechat' | 'add'
    let friendRequests = [];      // 云端收到的好友申请
    let playerSearchResults = []; // 搜索玩家结果
    let playerSearchStatus = '';  // 搜索提示
    let incomingGameInvite = null; // 实时收到的局内好友邀约弹窗
    let socialPollTimer = 1.5;    // 后台社交心跳与收件箱轮询计时
    let wxOpenDataInited = false;
    let wxLoginRect = null;       // 本帧需要叠加微信登录透明按钮的画布区域

    function closeTableDrawers() {
      uiToolsOpen = false;
      uiRulesOpen = false;
      uiPropsOpen = false;
      uiChatOpen = false;
      uiTingExpandOpen = false;
    }

    function addTaskProgress(taskId, delta = 1) {
      const wf = ensureDailyWelfare();
      wf.tasks[taskId] = (wf.tasks[taskId] || 0) + delta;
      persist();
    }

    function getWelfareBadgeCount() {
      const wf = ensureDailyWelfare();
      let cnt = 0;
      if (!wf.signedToday) cnt += 1;
      if (save.beans < BAILOUT_THRESHOLD && wf.bailoutUsed < DAILY_BAILOUT_LIMIT) cnt += 1;
      DAILY_TASKS.forEach((tk) => {
        if ((wf.tasks[tk.id] || 0) >= tk.target && !wf.claimedTasks[tk.id]) cnt += 1;
      });
      return cnt;
    }

    function claimDailySignIn() {
      const wf = ensureDailyWelfare();
      if (wf.signedToday) return false;
      const dayIdx = Math.min(SIGNIN_REWARDS.length - 1, wf.signInStreak % 7);
      const reward = SIGNIN_REWARDS[dayIdx];
      wf.signedToday = true;
      wf.signInStreak = (wf.signInStreak % 7) + 1;
      save.beans += reward;
      persist();
      if (typeof platform.reportWxCloudScore === 'function') platform.reportWxCloudScore(save.beans, save.wins);
      audio.hu();
      spawnBurst(W / 2, H / 2, '#fde047', 26);
      platform.showToast(`📅 签到成功！领取 +${reward} 积分`);
      return reward;
    }

    function claimDailyTask(taskId) {
      const wf = ensureDailyWelfare();
      const tk = DAILY_TASKS.find((t) => t.id === taskId);
      if (!tk || wf.claimedTasks[taskId] || (wf.tasks[taskId] || 0) < tk.target) return false;
      wf.claimedTasks[taskId] = true;
      save.beans += tk.reward;
      persist();
      if (typeof platform.reportWxCloudScore === 'function') platform.reportWxCloudScore(save.beans, save.wins);
      audio.join();
      spawnBurst(W / 2, H / 2, '#34d399', 20);
      platform.showToast(`🎯 完成任务，领取 +${tk.reward} 积分！`);
      return tk.reward;
    }

    function claimBailout() {
      const wf = ensureDailyWelfare();
      if (save.beans >= BAILOUT_THRESHOLD) {
        platform.showToast(`当前积分充足（${save.beans}分），低于 ${BAILOUT_THRESHOLD} 分时可领救济金`);
        return 0;
      }
      let grant = 0;
      if (wf.bailoutUsed < DAILY_BAILOUT_LIMIT) {
        wf.bailoutUsed += 1;
        grant = BAILOUT_AMOUNT;
      } else if (save.beans < 100) {
        // 3次用完后仍保留无限次低保，绝不让玩家卡死！
        grant = EMERGENCY_STIPEND;
      } else {
        platform.showToast('今日 3 次救济金已领完，可通过每日任务或幸运转盘继续免费领积分！');
        return 0;
      }
      save.beans += grant;
      persist();
      if (typeof platform.reportWxCloudScore === 'function') platform.reportWxCloudScore(save.beans, save.wins);
      showBailoutModal = false;
      audio.hu();
      spawnBurst(W / 2, H / 2, '#fde047', 28);
      platform.showToast(`🆘 暖心救济金到账 +${grant} 积分，祝你下把翻盘！`);
      return grant;
    }

    function startWheelSpin() {
      const wf = ensureDailyWelfare();
      if (wheelState.spinning) return false;
      const isFree = wf.wheelSpinsUsed < DAILY_WHEEL_LIMIT;
      if (isFree) {
        wf.wheelSpinsUsed += 1;
      } else {
        wf.paidSpinsUsed = wf.paidSpinsUsed || 0;
        if (wf.paidSpinsUsed >= DAILY_PAID_WHEEL_LIMIT) {
          platform.showToast('今日抽奖次数已全部用完，明天再来试试手气吧！');
          return false;
        }
        if (save.beans < WHEEL_EXTRA_COST) {
          platform.showToast(`积分不足（需 ${WHEEL_EXTRA_COST} 分），可先做任务或领救济金！`);
          checkAutoBailout();
          return false;
        }
        save.beans -= WHEEL_EXTRA_COST;
        wf.paidSpinsUsed += 1;
      }
      persist();
      const prizeIdx = Math.floor(Math.random() * WHEEL_SLICES.length);
      const sliceRad = (Math.PI * 2) / WHEEL_SLICES.length;
      // 指针在顶部 (-PI/2)，计算让 prizeIdx 中心恰好停在顶部的目标角度
      const targetCenter = -(prizeIdx + 0.5) * sliceRad - Math.PI / 2;
      const curMod = ((wheelState.angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const tgtMod = ((targetCenter % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const delta = ((tgtMod - curMod) + Math.PI * 2) % (Math.PI * 2);
      wheelState.spinning = true;
      wheelState.startAngle = wheelState.angle;
      wheelState.targetAngle = wheelState.angle + Math.PI * 2 * 5 + delta;
      wheelState.t = 0;
      wheelState.dur = 3.0;
      wheelState.prizeIdx = prizeIdx;
      wheelState.lastPrizeText = '';
      audio.deal();
      return true;
    }

    function checkAutoBailout() {
      const wf = ensureDailyWelfare();
      if (save.beans < BAILOUT_THRESHOLD && (wf.bailoutUsed < DAILY_BAILOUT_LIMIT || save.beans < 100)) {
        showBailoutModal = true;
      }
    }

    function sendQuickChat(chatItem, seatIdx = getCurrentViewSeat(), broadcast = true) {
      if (!round || !chatItem) return;
      const seat = round.seats[seatIdx];
      if (!seat) return;
      if (seatIdx === getCurrentViewSeat()) addTaskProgress('social_1', 1);
      setBubble(seat, chatItem.short);
      if (typeof audio.announceChat === 'function') {
        audio.announceChat(chatItem.id, chatItem.text);
      } else {
        audio.emote();
      }
      if (broadcast) {
        if (isCloudGuest()) {
          sendCloudGuestAction('quick_chat', { chatId: chatItem.id });
        } else if (isCloudHost()) {
          pushCloudSnapshot({ kind: 'quick_chat', fromSeat: seatIdx, chatId: chatItem.id });
        }
      }
    }

    function checkAndUnlockCodex(win, hand, melds, isKongWin, seat) {
      if (!win || !seat || !seat.isHuman || (round && round.hotseat && seat.idx !== 0)) return [];
      const tagStr = (win.tags || []).join(' ');
      const hits = [];
      if (tagStr.includes('清一色')) hits.push('qingyise');
      if (tagStr.includes('飘胡') || tagStr.includes('碰碰胡') || tagStr.includes('对对胡')) hits.push('piao');
      if (tagStr.includes('龙七对')) hits.push('longqidui');
      else if (tagStr.includes('七对') || tagStr.includes('七小对')) hits.push('qidui');
      if (isKongWin || tagStr.includes('杠上开花')) hits.push('gangkai');
      if (tagStr.includes('手把一') || tagStr.includes('金钩钓')) hits.push('shoubayi');
      if (win.isManBao) hits.push('manbao');
      if (tagStr.includes('三岔') || tagStr.includes('四岔') || tagStr.includes('大哥大')) hits.push('sicha_dageda');

      const newlyUnlocked = [];
      hits.forEach((cid) => {
        const prev = save.codex[cid] || 0;
        save.codex[cid] = prev + 1;
        if (prev === 0) {
          const entry = HAND_CODEX.find((c) => c.id === cid);
          if (entry) {
            save.beans += entry.reward;
            newlyUnlocked.push(entry);
          }
        }
      });
      if (hits.length > 0) persist();
      return newlyUnlocked;
    }

    function triggerWinCinematic(win, seat, isSelfDraw, isKongWin, newlyUnlocked = []) {
      const tagStr = (win.tags || []).join(' ');
      let theme = save.winFx || 'classic';
      let title = isKongWin ? '🌸 杠 上 开 花 !' : isSelfDraw ? '🎉 自 摸 胡 牌 !' : '🎉 胡 牌 大 捷 !';
      let accent = '#fde047';

      if (win.isManBao) {
        theme = 'gold_rain';
        title = '🧧 辽 阳 满 宝 !';
        accent = '#fbbf24';
      } else if (tagStr.includes('龙七对')) {
        theme = 'gold_rain';
        title = '👑 豪 华 龙 七 对 !';
        accent = '#fde047';
      } else if (tagStr.includes('清一色')) {
        theme = 'dragon_fire';
        title = '🐉 清 一 色 !';
        accent = '#34d399';
      } else if (isKongWin) {
        theme = 'sakura_rain';
        title = '🌸 杠 上 开 花 !';
        accent = '#f472b6';
      } else if (tagStr.includes('飘胡') || tagStr.includes('碰碰胡')) {
        title = '🔥 飘 胡 霸 桌 !';
        accent = '#fb923c';
      } else if (tagStr.includes('七对') || tagStr.includes('七小对')) {
        title = '💎 七 小 对 !';
        accent = '#38bdf8';
      }

      const isBig = win.fan >= 3 || isKongWin || win.isManBao || newlyUnlocked.length > 0 || tagStr.includes('清一色') || tagStr.includes('飘胡') || tagStr.includes('七对');
      if (isBig) {
        if (typeof audio.bigWin === 'function') audio.bigWin();
        screenShake = 0.36;
      }

      winCinematic = {
        t: 0,
        dur: isBig ? 1.75 : 1.05,
        theme,
        title,
        subtitle: `${seat.avatar} ${seat.name}  ·  ${win.fan}番 ${win.mult}倍`,
        tagsLine: (win.tags || []).slice(0, 4).join(' · '),
        accent,
        newlyUnlocked,
        isBig
      };
    }

    function assignMatchTitles(ranked) {
      const titles = {};
      if (!Array.isArray(ranked) || ranked.length === 0) return titles;
      const used = new Set();
      const pick = (p, badge, color) => {
        if (!p || titles[p.idx]) return false;
        titles[p.idx] = { badge, color };
        used.add(badge);
        return true;
      };

      // 1. 最高净赢 -> 东北雀神
      if (ranked[0] && ranked[0].net > 0) {
        pick(ranked[0], '🏆 东北雀神', '#f59e0b');
      }
      // 2. 点炮最多 (>=2) -> 慈善点炮王
      const topChuck = [...ranked].sort((a, b) => (b.chucks || 0) - (a.chucks || 0))[0];
      if (topChuck && (topChuck.chucks || 0) >= 2) pick(topChuck, '💣 慈善点炮王', '#f43f5e');

      // 3. 被砸鸡蛋/番茄最多 (>=2) -> 鸡蛋收割机
      const topEgg = [...ranked].sort((a, b) => (b.eggsReceived || 0) - (a.eggsReceived || 0))[0];
      if (topEgg && (topEgg.eggsReceived || 0) >= 2) pick(topEgg, '🥚 鸡蛋收割机', '#eab308');

      // 4. 开杠最多 (>=2) -> 开杠狂魔
      const topKong = [...ranked].sort((a, b) => (b.kongs || 0) - (a.kongs || 0))[0];
      if (topKong && (topKong.kongs || 0) >= 2) pick(topKong, '⚡ 开杠狂魔', '#8b5cf6');

      // 5. 收到玫瑰/比心最多 (>=2) -> 牌桌万人迷
      const topRose = [...ranked].sort((a, b) => (b.rosesReceived || 0) - (a.rosesReceived || 0))[0];
      if (topRose && (topRose.rosesReceived || 0) >= 2) pick(topRose, '🌹 牌桌万人迷', '#ec4899');

      // 6. 单局最高番 (>=4) -> 大牌制造机
      const topFan = [...ranked].sort((a, b) => (b.maxFan || 0) - (a.maxFan || 0))[0];
      if (topFan && (topFan.maxFan || 0) >= 4) pick(topFan, '🔥 大牌制造机', '#f97316');

      // 7. 辽阳养鸡大户
      const topJi = [...ranked].sort((a, b) => (b.jiCount || 0) - (a.jiCount || 0))[0];
      if (topJi && (topJi.jiCount || 0) >= 2) pick(topJi, '🐓 辽阳养鸡大户', '#ef4444');

      // 其余兜底搞笑称号
      const fallbacks = [
        ['🛡️ 稳健防守王', '#0ea5e9'],
        ['🍵 佛系养生王', '#10b981'],
        ['🎲 好运潜力股', '#6366f1'],
        ['✨ 牌桌气氛组', '#ec4899']
      ];
      let fi = 0;
      ranked.forEach((p) => {
        if (!titles[p.idx]) {
          const [badge, color] = fallbacks[fi % fallbacks.length];
          fi += 1;
          titles[p.idx] = { badge, color };
        }
      });
      return titles;
    }

    function applyProfilePatch(patch = {}) {
      if (patch.name !== undefined) {
        const clean = String(patch.name).trim().slice(0, 10);
        if (clean) save.profile.name = clean;
      }
      if (patch.avatar !== undefined && patch.avatar) save.profile.avatar = patch.avatar;
      if (patch.avatarUrl !== undefined) save.profile.avatarUrl = patch.avatarUrl || '';
      if (patch.wxLoggedIn !== undefined) save.profile.wxLoggedIn = Boolean(patch.wxLoggedIn);
      if (patch.customName !== undefined) save.profile.customName = Boolean(patch.customName);
      persist();

      if (cloud && typeof cloud.updateLocalProfile === 'function') {
        cloud.updateLocalProfile(save.profile);
      }
      // 同步刷新当前牌桌与房间内自己的昵称头像
      const myIdx = round ? (round.cloudOnline ? round.mySeatIdx : 0) : 0;
      if (round && round.seats[myIdx] && !round.hotseat) {
        round.seats[myIdx].name = save.profile.name;
        round.seats[myIdx].avatar = save.profile.avatar;
        round.seats[myIdx].avatarUrl = save.profile.avatarUrl;
      }
      if (match && match.players[myIdx] && !match.hotseat) {
        match.players[myIdx].name = save.profile.name;
        match.players[myIdx].avatar = save.profile.avatar;
        match.players[myIdx].avatarUrl = save.profile.avatarUrl;
      }
      if (inviteRoom && inviteRoom.seats && inviteRoom.seats[inviteRoom.mySeatIdx]) {
        inviteRoom.seats[inviteRoom.mySeatIdx].name = save.profile.name;
        inviteRoom.seats[inviteRoom.mySeatIdx].avatar = save.profile.avatar;
        inviteRoom.seats[inviteRoom.mySeatIdx].avatarUrl = save.profile.avatarUrl;
      }
      if (typeof platform.reportWxCloudScore === 'function') {
        platform.reportWxCloudScore(save.beans, save.wins);
      }
    }

    function handleWxLoginSuccess(wxProf) {
      if (!wxProf) return;
      const nextName = save.profile.customName
        ? save.profile.name
        : (wxProf.name || save.profile.name);
      applyProfilePatch({
        name: nextName,
        avatarUrl: wxProf.avatarUrl || '',
        wxLoggedIn: true
      });
      audio.join();
      platform.showToast(`✅ 微信登录成功，欢迎 ${save.profile.name}`);
      if (round && screen === 'playing') {
        round.bannerText = `✅ 微信登录成功，欢迎 ${save.profile.name}！`;
        round.bannerTimer = 2.8;
      }
      refreshSocialData();
    }

    function promptEditNickname() {
      audio.button();
      platform.promptText('修改游戏昵称（最多10字）', save.profile.name, (val) => {
        const clean = String(val || '').trim().slice(0, 10);
        if (!clean) return;
        applyProfilePatch({ name: clean, customName: true });
        audio.tileTap();
        platform.showToast(`✅ 昵称已修改为：${clean}`);
        if (round && screen === 'playing') {
          round.bannerText = `✅ 昵称已更新为：${clean}`;
          round.bannerTimer = 2.5;
        }
      }, '保存');
    }

    function triggerBrowserOrFallbackWxLogin() {
      audio.button();
      if (platform.isWeChat) {
        platform.showToast('请点击绿色「微信登录」按钮完成微信授权');
        return;
      }
      platform.promptText('模拟微信登录（输入微信昵称）', save.profile.name, (val) => {
        const clean = String(val || '').trim().slice(0, 10);
        if (!clean) return;
        handleWxLoginSuccess({ name: clean, avatarUrl: '', wxLoggedIn: true });
      }, '微信登录');
    }

    function refreshSocialData() {
      if (!cloud || !cloud.isAvailable()) return;
      cloud.syncMyProfile({
        status: screen === 'playing' ? 'playing' : 'idle',
        roomCode: (inviteRoom && inviteRoom.code) || (round && round.roomCode) || '',
        roomDocId: (inviteRoom && inviteRoom.docId) || '',
        roomMode: mode || 'quad'
      });
      cloud.pollSocialInbox().then((inbox) => {
        if (!inbox) return;
        if (Array.isArray(inbox.newFriends) && inbox.newFriends.length > 0) {
          inbox.newFriends.forEach((nf) => upsertFriend(nf));
        }
        friendRequests = Array.isArray(inbox.requests) ? inbox.requests : [];
        if (inbox.invite && (!incomingGameInvite || incomingGameInvite.id !== inbox.invite.id)) {
          // 若当前不在同一房间则弹出实时受邀横幅
          if (!inviteRoom || inviteRoom.code !== inbox.invite.roomCode) {
            incomingGameInvite = inbox.invite;
            audio.invite();
          }
        }
      });
      const localIds = (save.friends || []).map((f) => f.id).filter((id) => id && !String(id).startsWith('manual_'));
      cloud.fetchFriendsProfiles(localIds).then((profiles) => {
        if (!Array.isArray(profiles) || profiles.length === 0) return;
        profiles.forEach((p) => {
          upsertFriend({
            id: p.id,
            shortId: p.shortId,
            name: p.name,
            avatar: p.avatar,
            avatarUrl: p.avatarUrl,
            onlineState: p.onlineState,
            roomCode: p.roomCode
          });
        });
      });
    }

    function initWxOpenDataFriends(force = false) {
      if (typeof platform.postOpenDataMessage !== 'function') return;
      if (!wxOpenDataInited) {
        wxOpenDataInited = true;
        platform.postOpenDataMessage({ type: 'init', width: 632, height: 214 });
      }
      if (typeof platform.reportWxCloudScore === 'function') {
        platform.reportWxCloudScore(save.beans, save.wins);
      }
      platform.postOpenDataMessage({ type: 'render_wx_friends', force: Boolean(force) });
    }

    // 启动时静默检查微信登录态与上报积分，保留游客免登录试玩体验
    if (typeof platform.checkWxAuthProfile === 'function') {
      platform.checkWxAuthProfile((wxProf) => {
        if (wxProf && wxProf.wxLoggedIn) {
          applyProfilePatch({
            name: save.profile.customName ? save.profile.name : (wxProf.name || save.profile.name),
            avatarUrl: wxProf.avatarUrl || '',
            wxLoggedIn: true
          });
        }
      });
    }
    if (typeof platform.reportWxCloudScore === 'function') {
      platform.reportWxCloudScore(save.beans, save.wins);
    }

    function upsertFriend(prof) {
      if (!prof || !prof.name) return;
      const myId = save.profile ? save.profile.id : (cloud ? cloud.getLocalProfile().id : 'local');
      if (prof.id && prof.id === myId) return;
      const cleanName = String(prof.name).replace(/\(AI\)|\(房主\)|（我）|\(我\)/g, '').trim();
      if (!cleanName || cleanName === '你' || cleanName === '房主') return;
      if (!Array.isArray(save.friends)) save.friends = [];
      const keyId = prof.id || `manual_${cleanName}`;
      const existing = save.friends.find((f) => f.id === keyId || (prof.shortId && f.shortId === prof.shortId) || f.name === cleanName);
      if (existing) {
        if (prof.id && String(existing.id).startsWith('manual_') && !String(prof.id).startsWith('manual_')) {
          existing.id = prof.id;
        }
        existing.name = cleanName;
        if (prof.shortId) existing.shortId = prof.shortId;
        if (prof.avatar) existing.avatar = prof.avatar;
        if (prof.avatarUrl !== undefined) existing.avatarUrl = prof.avatarUrl || existing.avatarUrl || '';
        if (prof.onlineState) existing.onlineState = prof.onlineState;
        if (prof.roomCode !== undefined) existing.roomCode = prof.roomCode;
        existing.games = (existing.games || 0) + (prof.incGame ? 1 : 0);
        existing.lastSeen = Date.now();
      } else {
        save.friends.unshift({
          id: keyId,
          shortId: prof.shortId || '',
          name: cleanName,
          avatar: prof.avatar || '🐼',
          avatarUrl: prof.avatarUrl || '',
          onlineState: prof.onlineState || 'offline',
          roomCode: prof.roomCode || '',
          games: prof.incGame ? 1 : 0,
          lastSeen: Date.now()
        });
        if (save.friends.length > 30) save.friends.length = 30;
      }
      persist();
    }

    function drawCircularAvatar(cx, cy, r, emoji, avatarUrl) {
      const img = avatarUrl && typeof platform.loadAvatarImage === 'function'
        ? platform.loadAvatarImage(avatarUrl)
        : null;
      ctx.save();
      if (img && img._loaded && img.width > 0) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
        ctx.restore();
        ctx.save();
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.72)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(30, 41, 59, 0.95)';
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `${Math.round(r * 1.2)}px sans-serif`;
        ctx.fillText(emoji || '🦊', cx, cy + 1);
      }
      ctx.restore();
    }

    function persist() {
      platform.setStorage(SAVE_KEY, save);
    }

    function toggleSound() {
      save.muted = audio.toggleMute();
      persist();
    }

    function cycleBgmTrack() {
      if (typeof audio.cycleBgm !== 'function') return;
      save.bgm = audio.cycleBgm();
      if (save.bgm !== 'off' && typeof audio.unlockAndStartBgm === 'function') {
        audio.unlockAndStartBgm();
      }
      persist();
      audio.button();
      if (round && typeof audio.getBgmTrackInfo === 'function') {
        const info = audio.getBgmTrackInfo();
        round.bannerText = `🎵 背景音乐：${info.name}`;
        round.bannerTimer = 2.2;
      }
    }

    function cycleVoiceStyle() {
      if (typeof audio.cycleVoiceStyle !== 'function') return;
      save.voiceStyle = audio.cycleVoiceStyle();
      persist();
      audio.button();
      const info = typeof audio.getVoiceStyleInfo === 'function'
        ? audio.getVoiceStyleInfo()
        : { name: '甜美普通话' };
      audio.announceAction('pong');
      if (round) {
        round.bannerText = `🎙️ 播报语音已切换：${info.name}`;
        round.bannerTimer = 2.2;
      }
    }

    function generateRoomCode() {
      return String(Math.floor(100000 + Math.random() * 900000));
    }

    function isCloudHost() {
      return Boolean(inviteRoom && inviteRoom.cloudReady && inviteRoom.isHost && round && round.cloudOnline);
    }

    function isCloudGuest() {
      return Boolean(inviteRoom && inviteRoom.cloudReady && !inviteRoom.isHost && round && round.cloudOnline);
    }

    function pushCloudSnapshot(eventInfo = null) {
      if (!cloud || !inviteRoom || !inviteRoom.cloudReady || !inviteRoom.isHost) return;
      if (!round || !round.cloudOnline) return;
      cloudStateVersion += 1;
      const snapshot = {
        version: cloudStateVersion,
        screen,
        mode,
        ruleset: save.ruleset,
        match,
        round,
        event: eventInfo ? { id: cloudStateVersion, ...eventInfo } : null
      };
      cloud.pushState(inviteRoom.code, cloudStateVersion, snapshot, screen === 'duo_lobby' ? 'waiting' : 'playing');
    }

    function sendCloudGuestAction(type, payload = {}) {
      if (!cloud || !inviteRoom || !inviteRoom.cloudReady || !round) return;
      cloud.sendAction(inviteRoom.code, round.mySeatIdx, type, {
        ...payload,
        expectedVersion: lastAppliedStateVersion
      });
    }

    function playSyncedEventAudio(ev) {
      if (!ev) return;
      if (ev.kind === 'deal') audio.deal();
      else if (ev.kind === 'discard') {
        if (
          lastOptimisticDiscard &&
          round &&
          ev.tileId === lastOptimisticDiscard.tileId &&
          ev.fromSeat === round.mySeatIdx &&
          Date.now() - lastOptimisticDiscard.ts < 4000
        ) {
          lastOptimisticDiscard = null;
          return;
        }
        audio.discard();
        if (ev.tileId >= 0) audio.announceTile(ev.tileId);
      } else if (ev.kind === 'chi') {
        audio.chi ? audio.chi() : audio.pong();
        audio.announceAction('chi');
      } else if (ev.kind === 'pong') {
        audio.pong();
        audio.announceAction('pong');
      } else if (ev.kind === 'kong' || ev.kind === 'angang' || ev.kind === 'bugang') {
        audio.kong();
        audio.announceAction(ev.kind === 'angang' ? 'angang' : ev.kind === 'bugang' ? 'bugang' : 'kong');
      } else if (ev.kind === 'hu') {
        const isMyWin = round && ev.winnerIdx === round.mySeatIdx;
        if (isMyWin) audio.hu();
        else audio.lose();
        audio.announceAction(ev.isKongWin ? 'gangkai' : (ev.isSelfDraw ? 'zimo' : 'hu'));
      } else if (ev.kind === 'draw_round') {
        audio.drawRound();
      } else if (ev.kind === 'throw_prop') {
        launchThrowProp(ev.fromSeat, ev.toSeat, ev.propId, false);
      } else if (ev.kind === 'quick_chat') {
        const ch = QUICK_CHATS.find((c) => c.id === ev.chatId);
        if (ch) sendQuickChat(ch, ev.fromSeat, false);
      } else if (ev.kind === 'emote') {
        audio.emote();
      }
    }

    function handleGuestAction(act) {
      if (!round || !act || typeof act.seatIdx !== 'number') return;
      const seatIdx = act.seatIdx;
      const p = act.payload || {};

      if (act.type === 'dingque' && round.phase === 'dingque') {
        confirmHumanDingque(p.suit, seatIdx);
        return;
      }
      if (act.type === 'throw_prop') {
        if (typeof p.toSeat === 'number' && p.propId) {
          launchThrowProp(seatIdx, p.toSeat, p.propId, true);
          pushCloudSnapshot({ kind: 'throw_prop', fromSeat: seatIdx, toSeat: p.toSeat, propId: p.propId });
        }
        return;
      }
      if (act.type === 'quick_chat') {
        const ch = QUICK_CHATS.find((c) => c.id === p.chatId);
        if (ch) {
          sendQuickChat(ch, seatIdx, false);
          pushCloudSnapshot({ kind: 'quick_chat', fromSeat: seatIdx, chatId: ch.id });
        }
        return;
      }
      if (act.type === 'emote') {
        const s = round.seats[seatIdx];
        if (s && p.msg) {
          audio.emote();
          setBubble(s, p.msg);
          spawnBurst(W / 2, 70, '#f472b6', 10);
          pushCloudSnapshot({ kind: 'emote' });
        }
        return;
      }

      if (round.activeHumanSeat !== seatIdx) return;

      // 拦截过期版本号的动作，防止延迟/重复点击导致错打下一回合的牌
      const turnBoundTypes = ['discard', 'hu', 'pong', 'kong', 'chi', 'special_kong', 'concealed_kong', 'add_kong', 'pass'];
      if (
        turnBoundTypes.includes(act.type) &&
        typeof p.expectedVersion === 'number' &&
        p.expectedVersion > 0 &&
        p.expectedVersion !== cloudStateVersion
      ) {
        return;
      }

      // 访客只要发来手动操作，立即解除其掉线超时托管状态
      if (round && round.seats[seatIdx] && round.seats[seatIdx].disconnectedAuto) {
        round.seats[seatIdx].disconnectedAuto = false;
        round.bannerText = `🟢 ${round.seats[seatIdx].name} 已重新连接，恢复手动出牌！`;
        round.bannerTimer = 2.6;
      }

      if (act.type === 'discard' && round.phase === 'player_discard') {
        const hand = round.seats[seatIdx].hand;
        let targetIdx = -1;
        if (typeof p.tileId === 'number') {
          if (typeof p.idx === 'number' && p.idx >= 0 && p.idx < hand.length && hand[p.idx] === p.tileId) {
            targetIdx = p.idx;
          } else {
            targetIdx = hand.indexOf(p.tileId);
          }
        } else if (typeof p.idx === 'number' && p.idx >= 0 && p.idx < hand.length) {
          targetIdx = p.idx;
        }
        if (targetIdx >= 0) {
          discardTile(seatIdx, targetIdx);
        }
      } else if (act.type === 'hu') {
        executeHumanHu(Boolean(p.isSelfDraw));
      } else if (act.type === 'pong' && round.phase === 'claim_prompt') {
        executeHumanPongOrKong(false);
      } else if (act.type === 'kong' && round.phase === 'claim_prompt') {
        executeHumanPongOrKong(true);
      } else if (act.type === 'chi' && round.phase === 'claim_prompt' && p.chiOpt) {
        executeHumanChi(p.chiOpt);
      } else if (act.type === 'special_kong' && round.phase === 'player_discard' && p.opt) {
        executeSpecialKong(p.opt);
      } else if (act.type === 'concealed_kong' && round.phase === 'player_discard' && typeof p.tileId === 'number') {
        executeConcealedKong(p.tileId);
      } else if (act.type === 'add_kong' && round.phase === 'player_discard' && typeof p.tileId === 'number') {
        executeAddKong(p.tileId);
      } else if (act.type === 'pass' && round.phase === 'claim_prompt') {
        audio.button();
        const nxt = nextActiveSeat(round.lastDiscard.fromSeat);
        round.turn = nxt;
        drawForSeat(nxt);
      }
    }

    function onCloudRoomDoc(doc) {
      if (!doc || !inviteRoom) return;
      inviteRoom.cloudReady = true;
      inviteRoom.cloudStatus = '🟢 云联机已连接';

      // 同步房间席位列表（并校准访客自己的权威座位号；支持局中好友热加入接管AI席位！）
      if (Array.isArray(doc.seats)) {
        const prevSeats = Array.isArray(inviteRoom.seats) ? inviteRoom.seats : [];
        const prevCount = prevSeats.filter(Boolean).length;
        const nextCount = doc.seats.filter(Boolean).length;
        inviteRoom.seats = doc.seats;

        // 自动收录同桌真人好友至牌友录
        doc.seats.forEach((s) => {
          if (s && s.id) upsertFriend({ id: s.id, name: s.name, avatar: s.avatar });
        });

        if (!inviteRoom.isHost && cloud) {
          const myId = cloud.getLocalProfile().id;
          const exactIdx = doc.seats.findIndex((s) => s && s.id === myId);
          if (exactIdx > 0) inviteRoom.mySeatIdx = exactIdx;
        }
        if (nextCount > prevCount) {
          audio.join();
          if (screen === 'duo_lobby') {
            inviteRoom.toast = `🎉 有新好友加入房间 #${inviteRoom.code}（当前 ${nextCount}/${doc.seats.length} 人）！`;
            inviteRoom.toastTimer = 3.2;
          } else if (inviteRoom.isHost && round && (screen === 'playing' || screen === 'round_end')) {
            // 局中热加入：新进房的好友直接接管对应号位的 AI 席位，无需重开！
            let hotJoined = [];
            doc.seats.forEach((ns, i) => {
              if (i > 0 && ns && !prevSeats[i] && round.seats[i]) {
                round.seats[i].isHuman = true;
                round.seats[i].playerId = ns.id || '';
                round.seats[i].name = ns.name || `好友${i}`;
                round.seats[i].avatar = ns.avatar || round.seats[i].avatar;
                round.seats[i].avatarUrl = ns.avatarUrl || '';
                if (match && match.players[i]) {
                  match.players[i].isHuman = true;
                  match.players[i].playerId = ns.id || '';
                  match.players[i].name = round.seats[i].name;
                  match.players[i].avatar = round.seats[i].avatar;
                  match.players[i].avatarUrl = round.seats[i].avatarUrl;
                }
                upsertFriend({ id: ns.id, name: round.seats[i].name, avatar: round.seats[i].avatar, avatarUrl: round.seats[i].avatarUrl, incGame: true });
                hotJoined.push(`${round.seats[i].name}(${i + 1}号位)`);
              }
            });
            if (hotJoined.length > 0) {
              round.cloudOnline = true;
              if (match) match.cloudOnline = true;
              round.bannerText = `🎉 好友 ${hotJoined.join('、')} 已加入牌桌接管席位！`;
              round.bannerTimer = 4.0;
              pushCloudSnapshot();
            }
          }
        }
      }

      // 访客同步房主切换的玩法与局数
      if (!inviteRoom.isHost && screen === 'duo_lobby') {
        if (doc.mode === 'duo' || doc.mode === 'quad') {
          inviteRoom.mode = doc.mode;
          mode = doc.mode;
        }
        const nr = doc.ruleset ? mj.normalizeRulesetId(doc.ruleset) : null;
        if (nr && mj.RULESETS[nr]) save.ruleset = nr;
        if (doc.rounds && ROUND_OPTIONS.includes(Number(doc.rounds))) save.matchRounds = Number(doc.rounds);
      }

      // 房主处理访客动作
      if (inviteRoom.isHost && doc.action && doc.action.seq > lastProcessedActionSeq) {
        lastProcessedActionSeq = doc.action.seq;
        handleGuestAction(doc.action);
        return;
      }

      // 若正在快速匹配界面，同步匹配席位并在4人凑齐时立刻开局
      if (screen === 'matching' && matchmaking && Array.isArray(doc.seats)) {
        matchmaking.seats = doc.seats.map((s) => (s ? { ...s, isAI: false } : null));
        matchmaking.cloudReady = true;
        const humanCnt = matchmaking.seats.filter((s) => s && !s.isAI).length;
        if (matchmaking.phase === 'searching') {
          matchmaking.statusText = humanCnt >= 4
            ? '🎉 4 位真人牌友已集结完毕，即将发牌！'
            : `🔍 已匹配 ${humanCnt}/4 位真人牌友（超 5 秒自动补 AI）...`;
          if (matchmaking.isHost && humanCnt >= 4) {
            matchmaking.phase = 'launching';
            matchmaking.launchTimer = 0.65;
            audio.join();
          }
        }
      }

      // 访客同步房主下发的最新牌局快照
      const st = doc.state || (doc.stateJson ? (() => { try { return JSON.parse(doc.stateJson); } catch (_) { return null; } })() : null);
      if (!inviteRoom.isHost && st && (doc.version > lastAppliedStateVersion || (doc.status === 'playing' && (screen === 'duo_lobby' || screen === 'matching')))) {
        if (screen === 'matching') matchmaking = null;
        lastAppliedStateVersion = Math.max(lastAppliedStateVersion, doc.version || 0);
        guestPendingAction = false;
        guestPendingTimer = 0;
        mode = st.mode || inviteRoom.mode;
        if (st.ruleset && mj.RULESETS[st.ruleset]) save.ruleset = st.ruleset;
        match = st.match || null;
        round = st.round || null;
        if (round) {
          round.cloudOnline = true;
          round.mySeatIdx = inviteRoom.mySeatIdx;
          round.viewSeat = inviteRoom.mySeatIdx;
          round.handoffTarget = -1;
        }
        screen = st.screen || 'playing';
        if (st.event && st.event.id > lastSyncedEventId) {
          lastSyncedEventId = st.event.id;
          playSyncedEventAudio(st.event);
        }
      }
    }

    function buildRoomSharePayload() {
      const cfg = mj.RULESETS[save.ruleset];
      const m = (inviteRoom && inviteRoom.mode) || mode || 'duo';
      const modeLabel = m === 'quad' ? '四人桌' : '1v1';
      if (inviteRoom) {
        const docParam = inviteRoom.docId ? `&docId=${encodeURIComponent(inviteRoom.docId)}` : '';
        return {
          title: `🀄 来【饭饭碰碰屋】${modeLabel}搓${save.matchRounds}局${cfg.name}！房间号：${inviteRoom.code}`,
          query: `mode=${m}&room=${inviteRoom.code}&ruleset=${save.ruleset}&rounds=${save.matchRounds}&host=好友${docParam}`
        };
      }
      return {
        title: `🀄 来【饭饭碰碰屋】一起玩${cfg.name}，好运连连！`,
        query: `mode=${m}&ruleset=${save.ruleset}&rounds=${save.matchRounds}`
      };
    }

    platform.setShareProvider(buildRoomSharePayload);

    function setRoomToast(msg) {
      if (inviteRoom) {
        inviteRoom.toast = msg;
        inviteRoom.toastTimer = 3.2;
      }
      platform.showToast(msg);
    }

    function openRoomLobby(opts = {}) {
      if (cloud) cloud.closeWatcher();
      const targetMode = opts.mode === 'quad' ? 'quad' : 'duo';
      const seatCount = targetMode === 'quad' ? 4 : 2;
      const code = opts.code || generateRoomCode();
      const isHost = opts.isHost !== false;
      const nextRule = opts.ruleset ? mj.normalizeRulesetId(opts.ruleset) : null;
      if (nextRule && mj.RULESETS[nextRule]) save.ruleset = nextRule;
      if (opts.rounds && ROUND_OPTIONS.includes(Number(opts.rounds))) save.matchRounds = Number(opts.rounds);
      persist();

      const localProf = cloud ? cloud.getLocalProfile() : { id: 'local', name: '你', avatar: '🦊' };
      const initSeats = new Array(seatCount).fill(null);
      if (isHost) {
        initSeats[0] = { id: localProf.id, name: '你(房主)', avatar: '🦊', isHost: true };
      } else {
        initSeats[0] = { id: 'host', name: (opts.friendProfile && opts.friendProfile.name) || '房主', avatar: '🐼', isHost: true };
        initSeats[1] = { id: localProf.id, name: '你', avatar: '🦊', isHost: false };
      }

      cloudStateVersion = 0;
      lastProcessedActionSeq = 0;
      lastAppliedStateVersion = 0;
      lastSyncedEventId = 0;

      inviteRoom = {
        code,
        docId: opts.docId || '',
        mode: targetMode,
        isHost,
        mySeatIdx: isHost ? 0 : 1,
        seats: initSeats,
        cloudReady: false,
        cloudStatus: cloud && cloud.isAvailable() ? '🟡 正在连接微信云...' : '⚪ 本地模式',
        lastError: '',
        inviteSent: false,
        toast: opts.toast || '',
        toastTimer: opts.toast ? 3.5 : 0
      };
      mode = targetMode;
      screen = 'duo_lobby';

      if (cloud && cloud.isAvailable()) {
        const task = isHost
          ? cloud.createRoom({
              code,
              mode: targetMode,
              ruleset: save.ruleset,
              rounds: save.matchRounds,
              hostProfile: { name: save.profile.name, avatar: save.profile.avatar, avatarUrl: save.profile.avatarUrl }
            })
          : cloud.joinRoom(code, { name: save.profile.name, avatar: save.profile.avatar, avatarUrl: save.profile.avatarUrl }, opts.docId || '');

        task.then((res) => {
          if (!inviteRoom || inviteRoom.code !== code) return;
          if (res && res.ok) {
            inviteRoom.cloudReady = true;
            inviteRoom.cloudStatus = '🟢 云联机已连接';
            inviteRoom.lastError = '';
            inviteRoom.docId = res.docId || inviteRoom.docId;
            inviteRoom.mySeatIdx = res.seatIdx;
            inviteRoom.isHost = isHost && res.seatIdx === 0;
            if (res.room && Array.isArray(res.room.seats)) inviteRoom.seats = res.room.seats;
            if (res.room && res.room.mode) {
              inviteRoom.mode = res.room.mode;
              mode = res.room.mode;
            }
            cloud.watchRoom(
              code,
              onCloudRoomDoc,
              () => {
                if (inviteRoom && inviteRoom.code === code) {
                  inviteRoom.cloudStatus = '🟠 云连接重连中...';
                }
              },
              () => {
                if (inviteRoom && inviteRoom.code === code) {
                  inviteRoom.cloudReady = true;
                  inviteRoom.cloudStatus = '🟢 云联机已连接';
                }
              }
            );
            if (!isHost) {
              inviteRoom.toast = `🟢 已连入云房间 #${code}（${res.seatIdx + 1}号位），等待房主开局！`;
              inviteRoom.toastTimer = 3.5;
              // 若加入的是正在进行中的对局，立刻同步当前牌局状态进入牌桌
              if (res.room && res.room.status === 'playing' && (res.room.stateJson || res.room.state)) {
                onCloudRoomDoc(res.room);
              }
            }
          } else {
            inviteRoom.cloudReady = false;
            inviteRoom.cloudStatus = '⚪ 本地模式(点重试)';
            const reason = (res && res.reason) || '未开通微信云开发';
            inviteRoom.lastError = reason;
            inviteRoom.toast = `⚠️ ${reason}`;
            inviteRoom.toastTimer = 8.0;
          }
        });
      }
    }

    function openDuoLobby(opts = {}) {
      openRoomLobby({ mode: 'duo', ...opts });
    }

    /**
     * ⚡ 快速匹配普通玩家（优先通过微信云端实时匹配同玩法/同场次真人；超过 5 秒未凑齐 4 人则自动由 AI 补位开局！）
     */
    function startQuickMatch() {
      let tier = ROOM_TIERS.find((t) => t.id === save.roomTier) || ROOM_TIERS[0];
      if (save.beans < tier.minBeans) {
        tier = ROOM_TIERS[0];
        save.roomTier = tier.id;
        persist();
        platform.showToast('积分不足所选高倍场，已自动切入【🍵 休闲场】匹配');
      }
      if (cloud && typeof cloud.closeWatcher === 'function') cloud.closeWatcher();
      closeTableDrawers();
      showRulesModal = false;
      showSettingsModal = false;
      showShopModal = false;
      showFriendsModal = false;
      showWelfareModal = false;

      const mySeat = {
        id: save.profile.id,
        name: save.profile.name || '你',
        avatar: save.profile.avatar || '🦊',
        avatarUrl: save.profile.avatarUrl || '',
        isHost: true,
        isAI: false
      };
      matchmaking = {
        mode: 'quad',
        ruleset: save.ruleset,
        tierId: tier.id,
        tierName: tier.name,
        stakeMult: tier.mult,
        tableFee: tier.fee,
        rounds: save.matchRounds || 4,
        elapsed: 0,
        maxWait: MATCHMAKING_AI_WAIT_SEC,
        phase: 'searching',
        launchTimer: 0,
        cloudReady: false,
        isHost: true,
        code: '',
        docId: '',
        mySeatIdx: 0,
        seats: [mySeat, null, null, null],
        statusText: '🔍 正在为您匹配同城牌友（满 5 秒少人自动 AI 补位）...'
      };
      screen = 'matching';

      if (cloud && cloud.isAvailable() && typeof cloud.findOrCreateMatchRoom === 'function') {
        const myReqRef = matchmaking;
        cloud.findOrCreateMatchRoom({
          mode: 'quad',
          ruleset: save.ruleset,
          tierId: tier.id,
          rounds: matchmaking.rounds,
          hostProfile: { name: save.profile.name, avatar: save.profile.avatar, avatarUrl: save.profile.avatarUrl || '' }
        }).then((res) => {
          if (!matchmaking || matchmaking !== myReqRef || screen !== 'matching') return;
          if (res && res.ok) {
            matchmaking.cloudReady = true;
            matchmaking.isHost = Boolean(res.isHost);
            matchmaking.code = String(res.code || '');
            matchmaking.docId = res.docId || '';
            matchmaking.mySeatIdx = typeof res.seatIdx === 'number' ? res.seatIdx : 0;
            if (res.room && Array.isArray(res.room.seats)) {
              matchmaking.seats = res.room.seats.map((s) => (s ? { ...s, isAI: false } : null));
            }
            inviteRoom = {
              code: matchmaking.code,
              docId: matchmaking.docId,
              mode: 'quad',
              isHost: matchmaking.isHost,
              mySeatIdx: matchmaking.mySeatIdx,
              seats: matchmaking.seats.map((s) => (s && !s.isAI ? s : null)),
              cloudReady: true,
              cloudStatus: '🟢 匹配队列已连接',
              lastError: '',
              inviteSent: false,
              toast: '',
              toastTimer: 0
            };
            cloud.watchRoom(matchmaking.code, onCloudRoomDoc, () => {}, () => {});
            const humanCnt = matchmaking.seats.filter((s) => s && !s.isAI).length;
            if (humanCnt >= 2) audio.join();
            if (matchmaking.isHost && humanCnt >= 4 && matchmaking.phase === 'searching') {
              matchmaking.phase = 'launching';
              matchmaking.launchTimer = 0.65;
              matchmaking.statusText = '🎉 4 位真人牌友已集结完毕，即将发牌！';
            } else {
              matchmaking.statusText = `🔍 已连入在线匹配池（${humanCnt}/4 真人 · 满 5 秒自动补 AI）...`;
            }
          }
        });
      }
    }

    function cancelQuickMatch() {
      audio.button();
      if (cloud && typeof cloud.cancelMatchRoom === 'function') {
        cloud.cancelMatchRoom();
      } else if (cloud && typeof cloud.closeWatcher === 'function') {
        cloud.closeWatcher();
      }
      matchmaking = null;
      inviteRoom = null;
      screen = 'menu';
    }

    function launchMatchedGame() {
      if (!matchmaking) return;
      const mm = matchmaking;
      matchmaking = null;
      const realHumans = (mm.seats || []).filter((s) => s && !s.isAI);
      if (mm.cloudReady && mm.isHost && realHumans.length >= 2) {
        startMatch('quad', {
          cloudOnline: true,
          cloudSeats: mm.seats.map((s) => (s && !s.isAI ? s : null)),
          roomCode: mm.code,
          totalRounds: mm.rounds
        });
      } else {
        if (cloud && typeof cloud.cancelMatchRoom === 'function') cloud.cancelMatchRoom();
        else if (cloud && typeof cloud.closeWatcher === 'function') cloud.closeWatcher();
        inviteRoom = null;
        startMatch('quad', { totalRounds: mm.rounds });
      }
    }

    /**
     * 局内直接创建/复用当前牌局对应的实时云房间（不退出当前对局，好友进房即可热接管 AI 席位）
     */
    function ensureLiveInviteRoomForCurrentMatch() {
      const targetMode = mode === 'quad' ? 'quad' : 'duo';
      const seatCount = targetMode === 'quad' ? 4 : 2;
      if (inviteRoom && inviteRoom.mode === targetMode && (inviteRoom.cloudReady || isCloudGuest())) {
        return inviteRoom;
      }

      const code = (round && round.roomCode) || (match && match.roomCode) || generateRoomCode();
      const seats = new Array(seatCount).fill(null);
      seats[0] = { id: save.profile.id, name: save.profile.name, avatar: save.profile.avatar, avatarUrl: save.profile.avatarUrl || '', isHost: true };
      if (round && Array.isArray(round.seats)) {
        round.roomCode = code;
        if (match) match.roomCode = code;
      }

      inviteRoom = {
        code,
        docId: '',
        mode: targetMode,
        isHost: true,
        mySeatIdx: 0,
        seats,
        cloudReady: false,
        cloudStatus: cloud && cloud.isAvailable() ? '🟡 正在建立局内联机房间...' : '⚪ 本地模式(支持转发房号)',
        lastError: '',
        inviteSent: false,
        toast: '',
        toastTimer: 0
      };

      if (cloud && cloud.isAvailable()) {
        cloud.closeWatcher();
        cloud.createRoom({
          code,
          mode: targetMode,
          ruleset: save.ruleset,
          rounds: match ? match.totalRounds : save.matchRounds,
          hostProfile: { name: save.profile.name, avatar: save.profile.avatar, avatarUrl: save.profile.avatarUrl || '' }
        }).then((res) => {
          if (!inviteRoom || inviteRoom.code !== code) return;
          if (res && res.ok) {
            inviteRoom.cloudReady = true;
            inviteRoom.cloudStatus = '🟢 云房间已就绪（好友可局中直接加入）';
            inviteRoom.docId = res.docId || '';
            inviteRoom.seats = (res.room && res.room.seats) || seats;
            if (round) round.cloudOnline = true;
            if (match) match.cloudOnline = true;
            cloud.watchRoom(
              code,
              onCloudRoomDoc,
              () => {
                if (inviteRoom && inviteRoom.code === code) inviteRoom.cloudStatus = '🟠 云连接重连中...';
              },
              () => {
                if (inviteRoom && inviteRoom.code === code) {
                  inviteRoom.cloudReady = true;
                  inviteRoom.cloudStatus = '🟢 云房间已就绪（好友可局中直接加入）';
                }
              }
            );
            // 立刻广播当前牌局快照，让刚进房的好友能瞬间接管席位
            if (round && screen === 'playing') pushCloudSnapshot();
          } else {
            inviteRoom.cloudReady = false;
            inviteRoom.cloudStatus = '⚪ 本地模式';
            inviteRoom.lastError = (res && res.reason) || '';
          }
        });
      }
      return inviteRoom;
    }

    function openInGameInvitePanel(tab = 'game') {
      audio.button();
      closeTableDrawers();
      friendsTab = tab || 'game';
      if (screen === 'playing' || screen === 'round_end') {
        ensureLiveInviteRoomForCurrentMatch();
      }
      refreshSocialData();
      if (friendsTab === 'wechat') initWxOpenDataFriends(true);
      showFriendsModal = true;
    }

    function triggerWeChatInvite(targetFriendName = '', stayOnScreen = false) {
      if (!inviteRoom && !stayOnScreen) {
        if (screen === 'playing' || screen === 'round_end') ensureLiveInviteRoomForCurrentMatch();
        else openDuoLobby();
      }
      const payload = buildRoomSharePayload();
      if (targetFriendName) {
        payload.title = `@${targetFriendName} ${payload.title}`;
      }
      if (inviteRoom) inviteRoom.inviteSent = true;
      audio.invite();
      const codeStr = inviteRoom ? `（房号 #${inviteRoom.code}）` : '';
      if (platform.isWeChat) {
        if (inviteRoom) {
          inviteRoom.toast = `📨 正在拉起微信转发${codeStr}，好友点击卡片即可直接进桌！`;
          inviteRoom.toastTimer = 4.5;
        }
        const ok = platform.shareInvite(payload, (errMsg) => {
          setRoomToast(`⚠️ 转发未拉起(${errMsg})，请点右上角「···」转发或切体验版！`);
        });
        if (!ok) {
          setRoomToast(`⚠️ 当前版本不支持主动拉起转发，请点右上角「···」→ 转发给朋友！`);
        }
      } else {
        platform.shareInvite(payload);
        setRoomToast(`🔗 已复制邀请链接${codeStr}${targetFriendName ? `（发给 ${targetFriendName}）` : ''}！`);
      }
      if (round && screen === 'playing' && inviteRoom) {
        round.bannerText = `📨 已发起局内邀请（房号 #${inviteRoom.code}），好友进房后将直接接管 AI 席位！`;
        round.bannerTimer = 3.5;
      }
      // 每日首次邀请好友免费奖励 +200 积分
      const wf = ensureDailyWelfare();
      if (!wf.inviteRewardClaimed) {
        wf.inviteRewardClaimed = true;
        save.beans += 200;
        persist();
        platform.showToast('🎁 每日首次邀好友成功，奖励 +200 积分！');
      }
    }

    function handleIncomingQuery(query) {
      if (!query || !query.room) return;
      const roomCode = String(query.room).replace(/[^0-9A-Za-z]/g, '').slice(0, 8);
      if (!roomCode) return;
      // 防止切回前台(onShow)重复触发同一房间进房逻辑
      if (inviteRoom && inviteRoom.code === roomCode && (screen === 'duo_lobby' || screen === 'playing')) {
        return;
      }
      const hostName = query.host ? String(query.host).slice(0, 6) : '微信好友';
      const qMode = query.mode === 'quad' ? 'quad' : 'duo';
      const docId = query.docId ? decodeURIComponent(String(query.docId)) : '';
      openRoomLobby({
        mode: qMode,
        code: roomCode,
        docId,
        ruleset: query.ruleset,
        rounds: query.rounds,
        isHost: false,
        friendProfile: { name: hostName, avatar: '🐼' },
        toast: `🎉 正在加入好友${qMode === 'quad' ? '四人' : '1v1'}房间 #${roomCode}...`
      });
      audio.join();
    }

    // 监听微信冷启动 / 切回前台时的好友邀请参数
    handleIncomingQuery(platform.getLaunchQuery());
    platform.onShowQuery(handleIncomingQuery);

    function spawnBurst(x, y, color, count = 16) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 50 + Math.random() * 140;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 25,
          r: 2.2 + Math.random() * 2.5,
          color,
          life: 0.5 + Math.random() * 0.35,
          maxLife: 0.85
        });
      }
    }

    function setBubble(seat, text) {
      seat.bubble = text;
      seat.bubbleTimer = 2.4;
    }

    function getCurrentViewSeat() {
      if (!round) return 0;
      return round.cloudOnline ? round.mySeatIdx : (round.hotseat ? round.viewSeat : 0);
    }

    function getSeatAvatarPos(seatIdx, viewIdx = getCurrentViewSeat()) {
      if (!round) return { x: W / 2, y: H / 2 };
      if (seatIdx === viewIdx) return { x: 46, y: H - 124 };
      if (mode === 'duo') return { x: 348, y: 34 };
      const rel = (seatIdx - viewIdx + 4) % 4;
      if (rel === 1) return { x: W - 44, y: 110 };
      if (rel === 2) return { x: 348, y: 34 };
      if (rel === 3) return { x: 44, y: 110 };
      return { x: 46, y: H - 124 };
    }

    function launchThrowProp(fromSeatIdx, toSeatIdx, propId, triggerAiReply = true, combo = 1) {
      if (!round || fromSeatIdx === toSeatIdx) return;
      const prop = THROW_PROPS.find((p) => p.id === propId) || THROW_PROPS[0];
      if (typeof audio.throwWhoosh === 'function') audio.throwWhoosh();
      else audio.emote();
      flyingProps.push({
        fromSeat: fromSeatIdx,
        toSeat: toSeatIdx,
        propId: prop.id,
        t: 0,
        dur: 0.44 + Math.random() * 0.08,
        arcLift: 92 + Math.random() * 48,
        scatterX: (Math.random() - 0.5) * 18,
        scatterY: (Math.random() - 0.5) * 14,
        combo: Math.max(1, combo),
        trailAcc: 0,
        triggerAiReply: Boolean(triggerAiReply)
      });
    }

    function triggerPropThrow(toSeatIdx, propId, keepOpen = true) {
      if (!round) return;
      const viewIdx = getCurrentViewSeat();
      if (toSeatIdx < 0 || toSeatIdx === viewIdx || !round.seats[toSeatIdx]) return;
      const propObj = THROW_PROPS.find((p) => p.id === propId) || THROW_PROPS[0];
      const propCost = propObj.cost || 10;
      const mySeat = round.seats[viewIdx];
      // 互动整蛊道具消耗少量茶水积分（10/20分），让连击更有壕气与积分循环！
      if (mySeat) {
        if (mySeat.beans < propCost) {
          audio.lose();
          platform.showToast(`积分不足（${propObj.label}需 ${propCost} 积分），快去领救济金吧！`);
          if (viewIdx === 0 && !round.hotseat) checkAutoBailout();
          return;
        }
        mySeat.beans -= propCost;
        syncSeatBeansToMatch(mySeat);
      }
      addTaskProgress('social_1', 1);
      if (!keepOpen) {
        selectedThrowProp = null;
        propTargetSeat = -1;
      }
      // 连击计数（2.2秒内连续砸同一对手自动触发连击！）
      if (propCombo.toSeat === toSeatIdx && propCombo.timer > 0) {
        propCombo.count += 1;
        propCombo.propId = propId;
        propCombo.timer = 2.2;
      } else {
        propCombo = { toSeat: toSeatIdx, propId, count: 1, timer: 2.2 };
      }
      if (isCloudGuest()) {
        sendCloudGuestAction('throw_prop', { toSeat: toSeatIdx, propId });
        return;
      }
      launchThrowProp(viewIdx, toSeatIdx, propId, !round.cloudOnline, propCombo.count);
      if (isCloudHost()) {
        pushCloudSnapshot({ kind: 'throw_prop', fromSeat: viewIdx, toSeat: toSeatIdx, propId });
      }
    }

    // ==================== 固定局数赛制初始化 & 单局发牌 ====================
    function syncSeatBeansToMatch(seat) {
      if (match && match.players[seat.idx]) {
        match.players[seat.idx].beans = seat.beans;
      }
      if (seat.idx === 0 && (!round || !round.hotseat)) {
        save.beans = seat.beans;
        persist();
      }
    }

    function transferBeans(fromSeat, toSeat, amount) {
      const actual = Math.max(0, Math.min(fromSeat.beans, Math.round(amount)));
      fromSeat.beans -= actual;
      toSeat.beans += actual;
      syncSeatBeansToMatch(fromSeat);
      syncSeatBeansToMatch(toSeat);
      return actual;
    }

    function startMatch(selectedMode, opts = {}) {
      mode = selectedMode;
      const seatCount = mode === 'duo' ? 2 : 4;
      const cloudOnline = Boolean(opts.cloudOnline);
      const hotseat = !cloudOnline && mode === 'duo' && Boolean(opts.hotseat);
      const totalRounds = ROUND_OPTIONS.includes(Number(opts.totalRounds))
        ? Number(opts.totalRounds)
        : (save.matchRounds || 4);

      let tier = ROOM_TIERS.find((t) => t.id === save.roomTier) || ROOM_TIERS[0];
      if (!hotseat && !cloudOnline) {
        if (save.beans < BAILOUT_THRESHOLD) {
          checkAutoBailout();
          if (save.beans < BAILOUT_THRESHOLD) {
            save.beans += EMERGENCY_STIPEND;
            persist();
          }
        }
        if (save.beans < tier.minBeans) {
          tier = ROOM_TIERS[0];
          save.roomTier = tier.id;
          persist();
          platform.showToast('积分不足所选高倍场，已自动切回【🍵 休闲场】');
        }
        if (tier.fee > 0 && save.beans >= tier.fee) {
          save.beans -= tier.fee;
          persist();
          platform.showToast(`🍵 ${tier.name}开局，已扣茶水台费 ${tier.fee} 积分 (${tier.mult}倍底分)`);
        }
      }
      const p0Beans = (hotseat || cloudOnline) ? INITIAL_BEANS : save.beans;

      let players = [];
      if (cloudOnline && Array.isArray(opts.cloudSeats)) {
        const aiPool = [AI_PROFILES[1], AI_PROFILES[0], AI_PROFILES[2]];
        let aiCursor = 0;
        for (let i = 0; i < seatCount; i++) {
          const cs = opts.cloudSeats[i];
          if (cs) {
            players.push({
              idx: i,
              playerId: cs.id || '',
              name: cs.name || (i === 0 ? save.profile.name : `好友${i}`),
              avatar: cs.avatar || '🐼',
              avatarUrl: cs.avatarUrl || (i === 0 ? save.profile.avatarUrl : ''),
              isHuman: true,
              initialBeans: INITIAL_BEANS,
              beans: INITIAL_BEANS,
              wins: 0,
              selfDraws: 0,
              chucks: 0
            });
          } else {
            const prof = aiPool[aiCursor % aiPool.length];
            aiCursor += 1;
            players.push({
              idx: i,
              playerId: '',
              name: `${prof.name}(AI)`,
              avatar: prof.avatar,
              avatarUrl: '',
              isHuman: false,
              initialBeans: INITIAL_BEANS,
              beans: INITIAL_BEANS,
              wins: 0,
              selfDraws: 0,
              chucks: 0
            });
          }
        }
      } else {
        players = [
          {
            idx: 0,
            playerId: save.profile.id,
            name: hotseat ? '玩家A' : (save.profile.name || '你'),
            avatar: save.profile.avatar || '🦊',
            avatarUrl: hotseat ? '' : (save.profile.avatarUrl || ''),
            isHuman: true,
            initialBeans: p0Beans,
            beans: p0Beans,
            wins: 0,
            selfDraws: 0,
            chucks: 0
          }
        ];
        if (mode === 'duo') {
          const opp = hotseat ? { name: '玩家B', avatar: '🐼' } : (opts.opponent || AI_PROFILES[0]);
          players.push({
            idx: 1,
            name: opp.name,
            avatar: opp.avatar,
            isHuman: hotseat,
            initialBeans: INITIAL_BEANS,
            beans: INITIAL_BEANS,
            wins: 0,
            selfDraws: 0,
            chucks: 0
          });
        } else {
          [AI_PROFILES[1], AI_PROFILES[0], AI_PROFILES[2]].forEach((prof, i) => {
            players.push({
              idx: i + 1,
              name: prof.name,
              avatar: prof.avatar,
              isHuman: false,
              initialBeans: INITIAL_BEANS,
              beans: INITIAL_BEANS,
              wins: 0,
              selfDraws: 0,
              chucks: 0
            });
          });
        }
      }

      nextDealerIdx = -1;
      match = {
        mode,
        ruleset: save.ruleset,
        tierId: tier.id,
        tierName: tier.name,
        stakeMult: tier.mult,
        tableFee: tier.fee,
        totalRounds,
        currentRound: 1,
        completedRounds: 0,
        roomCode: opts.roomCode || null,
        opponentProfile: opts.opponent || null,
        cloudOnline,
        hotseat,
        players
      };

      startRound(selectedMode, opts, true);
    }

    function advanceNextRound() {
      if (!match) {
        startMatch(mode);
        return;
      }
      if (match.currentRound >= match.totalRounds) {
        screen = 'match_end';
        pushCloudSnapshot();
        return;
      }
      match.currentRound += 1;
      startRound(match.mode, {
        opponent: match.opponentProfile,
        roomCode: match.roomCode,
        cloudOnline: match.cloudOnline,
        hotseat: match.hotseat
      }, true);
    }

    function startRound(selectedMode, opts = {}, withinMatch = false) {
      if (!withinMatch || !match || match.mode !== selectedMode || match.ruleset !== save.ruleset) {
        startMatch(selectedMode, opts);
        return;
      }

      mode = selectedMode;
      closeTableDrawers();
      selectedThrowProp = null;
      propTargetSeat = -1;
      const cfg = mj.RULESETS[save.ruleset];
      const deck = mj.createDeck(save.ruleset);
      const seatCount = mode === 'duo' ? 2 : 4;
      const hotseat = match.hotseat;

      // 坐庄：首局随机定庄，后续连庄或下家上庄
      const dealerIdx = (nextDealerIdx >= 0 && nextDealerIdx < seatCount)
        ? nextDealerIdx
        : Math.floor(Math.random() * seatCount);

      // 辽阳 / 贾家湾玩法：翻1张牌，下张为混；辽阳额外有鸡牌（无枪）与余16张黄庄
      let flipTile = -1;
      let wildId = -1;
      let jiQiangTiles = [];
      if (save.ruleset === 'liaoyang' || save.ruleset === 'jiajiawan') {
        flipTile = deck.pop();
        wildId = mj.getNextTile(flipTile);
        if (save.ruleset === 'liaoyang') {
          jiQiangTiles = typeof mj.getJiTiles === 'function' ? mj.getJiTiles(flipTile) : mj.getJiQiangTiles(flipTile);
        }
      }
      const wallLimit = save.ruleset === 'liaoyang' ? 16 : 0;

      const seats = match.players.map((mp, idx) => ({
        idx,
        playerId: mp.playerId || '',
        name: mp.name,
        avatar: mp.avatar,
        avatarUrl: mp.avatarUrl || '',
        isHuman: mp.isHuman,
        isDealer: dealerIdx === idx,
        roundStartBeans: mp.beans,
        beans: mp.beans,
        hand: [],
        melds: [],
        discards: [],
        dingque: null,
        discardedHun: false,
        drawCount: 0,
        justDrew: false,
        won: false,
        bubble: '',
        bubbleTimer: 0
      }));

      for (let s = 0; s < seatCount; s++) {
        for (let k = 0; k < 13; k++) {
          seats[s].hand.push(deck.pop());
        }
        if (cfg.needDingque && (!seats[s].isHuman || (hotseat && s === 1))) {
          seats[s].dingque = mj.pickRecommendedDingque(seats[s].hand);
        }
        seats[s].hand = mj.sortHand(seats[s].hand, wildId, seats[s].dingque);
      }

      const roundTag = `第${match.currentRound}/${match.totalRounds}局`;
      const roomTag = match.roomCode ? ` · 房#${match.roomCode}` : '';
      let startBanner = `✨ ${roundTag} · ${cfg.name}${roomTag} · 开局大吉！`;
      if (save.ruleset === 'shenyang') {
        startBanner = `🀄 ${roundTag} · 沈阳${roomTag} · 庄:${seats[dealerIdx].name} · 需【开门+三色全+带幺九+有叉】`;
      } else if (save.ruleset === 'liaoyang') {
        const jqStr = jiQiangTiles.length > 0
          ? ` 鸡:${jiQiangTiles.map((t) => mj.getTileName(t)).join('/')}`
          : '';
        startBanner = `🀄 ${roundTag} · 辽阳${roomTag} · 庄:${seats[dealerIdx].name} · 翻${mj.getTileName(flipTile)}→混【${mj.getTileName(wildId)}】${jqStr}`;
      } else if (save.ruleset === 'jiajiawan') {
        startBanner = `🀄 ${roundTag} · 贾家湾${roomTag} · 庄:${seats[dealerIdx].name} · 翻${mj.getTileName(flipTile)}→混【${mj.getTileName(wildId)}】`;
      } else if (cfg.needDingque) {
        startBanner = `🌶️ ${roundTag} · ${cfg.name}${roomTag} · 请先选择本局定缺花色`;
      }

      const initViewSeat = match.cloudOnline ? 0 : (hotseat ? dealerIdx : 0);
      round = {
        ruleset: save.ruleset,
        stakeMult: (match && match.stakeMult) || 1,
        tierName: (match && match.tierName) || '🍵 休闲场',
        roomCode: match.roomCode,
        opponentProfile: match.opponentProfile,
        cloudOnline: Boolean(match.cloudOnline),
        mySeatIdx: 0,
        hotseat,
        viewSeat: initViewSeat,
        activeHumanSeat: dealerIdx,
        handoffTarget: -1,
        dealerIdx,
        flipTile,
        wildId,
        jiQiangTiles,
        wallLimit,
        roundCounted: false,
        lastActionWasKong: false,
        wall: deck,
        seats,
        turn: dealerIdx,
        phase: cfg.needDingque ? 'dingque' : (seats[dealerIdx].isHuman ? 'player_discard' : 'ai_think'),
        aiTimer: 1.35 + Math.random() * 0.65,
        pendingAiClaim: null,
        turnCountdown: cfg.needDingque ? CLAIM_TIMEOUT_SEC : TURN_TIMEOUT_SEC,
        turnMaxCountdown: cfg.needDingque ? CLAIM_TIMEOUT_SEC : TURN_TIMEOUT_SEC,
        lastWarnSec: -1,
        autoPlay: false,
        timedOutAuto: false,
        autoTimer: 0.85,
        selectedTileIdx: -1,
        lastDiscard: null,
        discardHistory: [],
        claimOptions: { canHu: false, canKong: false, canPong: false, chiOptions: [] },
        winners: [],
        bannerText: startBanner,
        bannerTimer: 4.0,
        winResult: null
      };

      selectedThrowProp = null;
      propTargetSeat = -1;
      flyingProps.length = 0;
      propImpacts.length = 0;
      screen = 'playing';
      audio.deal();
      if (!cfg.needDingque) {
        drawForSeat(dealerIdx, true);
        pushCloudSnapshot({ kind: 'deal' });
      } else {
        pushCloudSnapshot({ kind: 'deal' });
      }
    }

    function confirmHumanDingque(suit, targetSeatIdx = 0) {
      if (!round || round.phase !== 'dingque') return;
      const me = round.seats[targetSeatIdx] || round.seats[0];
      me.dingque = suit;
      me.hand = mj.sortHand(me.hand, -1, suit);
      round.seats.forEach((s) => {
        if (!s.dingque) {
          s.dingque = mj.pickRecommendedDingque(s.hand);
          s.hand = mj.sortHand(s.hand, -1, s.dingque);
        }
      });
      audio.pong();
      const suitName = suit === 'wan' ? '万' : suit === 'tong' ? '筒' : '条';
      round.bannerText = `🌶️ 定缺完成：本局缺【${suitName}】，请优先打出缺门牌！`;
      round.bannerTimer = 3.0;
      drawForSeat(round.dealerIdx);
    }

    function nextActiveSeat(fromIdx) {
      const n = round.seats.length;
      for (let step = 1; step <= n; step++) {
        const idx = (fromIdx + step) % n;
        if (!round.seats[idx].won) return idx;
      }
      return -1;
    }

    function getJiQiangBadge(tileId) {
      if (!round || !round.jiQiangTiles || round.jiQiangTiles.length === 0) return '';
      return round.jiQiangTiles.includes(tileId) ? '鸡' : '';
    }

    function randomAiThinkTime(extra = 0) {
      return Math.max(0.95, 1.25 + Math.random() * 0.9 + extra);
    }

    function randomAiClaimTime() {
      return 0.72 + Math.random() * 0.45;
    }

    function resetTurnTimer(sec = TURN_TIMEOUT_SEC) {
      if (!round) return;
      round.turnCountdown = sec;
      round.turnMaxCountdown = sec;
      round.lastWarnSec = -1;
    }

    function switchHumanView(targetIdx) {
      round.activeHumanSeat = targetIdx;
      if (round.cloudOnline) {
        round.viewSeat = round.mySeatIdx;
        round.handoffTarget = -1;
      } else if (round.hotseat && targetIdx !== round.viewSeat) {
        round.handoffTarget = targetIdx;
      } else {
        round.viewSeat = targetIdx;
      }
    }

    function drawForSeat(seatIdx, silent = false, fromKong = false, syncEvent = null) {
      if (!round) return;
      if (round.wall.length <= round.wallLimit) {
        finishRoundDraw();
        return;
      }
      const seat = round.seats[seatIdx];
      // 正常摸牌从牌墙前端抓(pop)；杠后补牌从牌墙末尾抓(shift)
      const tile = fromKong ? round.wall.shift() : round.wall.pop();
      // 抓牌后暂放手牌末尾（不立刻归入牌堆排序），待打出一张牌后再自动归位排序
      seat.hand.push(tile);
      seat.justDrew = true;
      seat.drawCount = (seat.drawCount || 0) + 1;
      round.lastActionWasKong = Boolean(fromKong);
      if (fromKong && !silent) {
        round.bannerText = `⚡ ${seat.name} 杠牌，从牌尾补抓一张！`;
        round.bannerTimer = 2.4;
      }
      if (!silent && seat.isHuman && (!round.cloudOnline || seatIdx === round.mySeatIdx)) audio.draw();

      if (seat.isHuman) {
        round.phase = 'player_discard';
        round.selectedTileIdx = -1;
        round.autoTimer = 0.85;
        resetTurnTimer(TURN_TIMEOUT_SEC);
        switchHumanView(seatIdx);
      } else {
        round.phase = 'ai_think';
        round.aiTimer = randomAiThinkTime(fromKong ? 0.35 : 0);
      }
      if (!silent) pushCloudSnapshot(syncEvent);
    }

    function popLastDiscardFromHistory(fromSeat, tileId) {
      if (!round || !Array.isArray(round.discardHistory)) return;
      for (let i = round.discardHistory.length - 1; i >= 0; i--) {
        const entry = round.discardHistory[i];
        if (entry.fromSeat === fromSeat && entry.tileId === tileId) {
          round.discardHistory.splice(i, 1);
          return;
        }
      }
    }

    function discardTile(seatIdx, tileIdx) {
      const seat = round.seats[seatIdx];
      const tileId = seat.hand[tileIdx];
      seat.hand.splice(tileIdx, 1);
      seat.justDrew = false;
      // 打完牌后，将保留的新摸牌自动归入牌堆排序
      seat.hand = mj.sortHand(seat.hand, round.wildId, seat.dingque);
      seat.discards.push(tileId);
      if (!Array.isArray(round.discardHistory)) round.discardHistory = [];
      round.discardHistory.push({ tileId, fromSeat: seatIdx });
      round.lastDiscard = { tileId, fromSeat: seatIdx };
      round.lastActionWasKong = false;
      round.selectedTileIdx = -1;
      audio.discard();
      audio.announceTile(tileId);

      // 辽阳麻将：误打混牌惩罚（本局不能胡，且黄庄剩余张数 +2）
      if (round.ruleset === 'liaoyang' && round.wildId >= 0 && tileId === round.wildId) {
        seat.discardedHun = true;
        round.wallLimit += 2;
        round.bannerText = `⚠️ ${seat.name} 误打混牌【${mj.getTileName(tileId)}】！本局禁胡，黄庄线+2（剩${round.wallLimit}张荒庄）`;
        round.bannerTimer = 3.8;
      }

      // 严格按麻将优先级判定响应：胡牌 > 明杠/碰牌 > 吃牌（兼顾人类玩家与 AI，防止下家吃牌截胡上/对家碰杠胡）
      const cfg = mj.RULESETS[round.ruleset];
      const isHun = round.wildId >= 0 && tileId === round.wildId;
      const canDrawMore = round.wall.length > round.wallLimit;

      const humanClaims = [];
      const aiCandidates = [];
      for (let step = 1; step < round.seats.length; step++) {
        const targetIdx = (seatIdx + step) % round.seats.length;
        const target = round.seats[targetIdx];
        if (target.won) continue;

        const canHu = Boolean(mj.canHu([...target.hand, tileId], round.wildId, target.dingque, {
          rulesetId: round.ruleset,
          melds: target.melds,
          discardedHun: target.discardedHun,
          isSelfDraw: false
        }));
        const sameCount = target.hand.filter((id) => id === tileId).length;
        const notDingque = !target.dingque || mj.getSuit(tileId) !== target.dingque;
        const canKong = !isHun && canDrawMore && sameCount >= 3 && notDingque;
        const canPong = !isHun && sameCount >= 2 && notDingque;
        const prevSeatIdx = (targetIdx - 1 + round.seats.length) % round.seats.length;
        const chiOptions = (cfg.canChi && !isHun && seatIdx === prevSeatIdx && notDingque)
          ? mj.getChiOptions(target.hand, tileId, round.wildId)
          : [];

        if (target.isHuman) {
          if (canHu || canKong || canPong || chiOptions.length > 0) {
            humanClaims.push({ targetIdx, canHu, canKong, canPong, chiOptions });
          }
        } else {
          aiCandidates.push({ targetIdx, ai: target, canHu, canKong, canPong, chiOptions });
        }
      }

      // 1. 人类玩家胡牌最高优先
      const humanHu = humanClaims.find((c) => c.canHu);
      if (humanHu) {
        round.claimOptions = { canHu: humanHu.canHu, canKong: humanHu.canKong, canPong: humanHu.canPong, chiOptions: humanHu.chiOptions };
        round.phase = 'claim_prompt';
        round.autoTimer = 0.85;
        resetTurnTimer(CLAIM_TIMEOUT_SEC);
        switchHumanView(humanHu.targetIdx);
        audio.claimAlert();
        pushCloudSnapshot({ kind: 'discard', tileId, fromSeat: seatIdx });
        return;
      }

      // 2. AI 点炮胡牌（加入自然真人反应停顿，让玩家看清落牌再胡）
      const aiHu = aiCandidates.find((c) => c.canHu);
      if (aiHu) {
        round.pendingAiClaim = { kind: 'hu', targetIdx: aiHu.targetIdx, tileId, fromSeat: seatIdx };
        round.phase = 'ai_claim_delay';
        round.aiTimer = randomAiClaimTime();
        pushCloudSnapshot({ kind: 'discard', tileId, fromSeat: seatIdx });
        return;
      }

      // 3. 人类玩家明杠 / 碰牌
      const humanPK = humanClaims.find((c) => c.canKong || c.canPong);
      if (humanPK) {
        round.claimOptions = { canHu: false, canKong: humanPK.canKong, canPong: humanPK.canPong, chiOptions: humanPK.chiOptions };
        round.phase = 'claim_prompt';
        round.autoTimer = 0.85;
        resetTurnTimer(CLAIM_TIMEOUT_SEC);
        switchHumanView(humanPK.targetIdx);
        audio.claimAlert();
        pushCloudSnapshot({ kind: 'discard', tileId, fromSeat: seatIdx });
        return;
      }

      // 4. AI 明杠或未开门碰牌（带真人反应停顿，避免秒碰秒杠让人眼花）
      const aiKong = aiCandidates.find((c) => c.canKong);
      if (aiKong) {
        round.pendingAiClaim = { kind: 'kong', targetIdx: aiKong.targetIdx, tileId, fromSeat: seatIdx };
        round.phase = 'ai_claim_delay';
        round.aiTimer = randomAiClaimTime();
        pushCloudSnapshot({ kind: 'discard', tileId, fromSeat: seatIdx });
        return;
      }

      if (round.ruleset === 'shenyang' || round.ruleset === 'liaoyang' || round.ruleset === 'jiajiawan') {
        const aiPong = aiCandidates.find((c) => c.canPong && !mj.hasOpenDoor(c.ai.melds));
        if (aiPong) {
          round.pendingAiClaim = { kind: 'pong', targetIdx: aiPong.targetIdx, tileId, fromSeat: seatIdx };
          round.phase = 'ai_claim_delay';
          round.aiTimer = randomAiClaimTime();
          pushCloudSnapshot({ kind: 'discard', tileId, fromSeat: seatIdx });
          return;
        }
      }

      // 5. 人类下家吃牌
      const humanChi = humanClaims.find((c) => c.chiOptions.length > 0);
      if (humanChi) {
        round.claimOptions = { canHu: false, canKong: false, canPong: false, chiOptions: humanChi.chiOptions };
        round.phase = 'claim_prompt';
        round.autoTimer = 0.85;
        resetTurnTimer(CLAIM_TIMEOUT_SEC);
        switchHumanView(humanChi.targetIdx);
        audio.claimAlert();
        pushCloudSnapshot({ kind: 'discard', tileId, fromSeat: seatIdx });
        return;
      }

      // 6. 未开门 AI 下家吃牌开门（带真人反应停顿）
      if (cfg.canChi && (round.ruleset === 'shenyang' || round.ruleset === 'liaoyang' || round.ruleset === 'jiajiawan')) {
        const aiChi = aiCandidates.find((c) => c.chiOptions.length > 0 && !mj.hasOpenDoor(c.ai.melds));
        if (aiChi) {
          round.pendingAiClaim = { kind: 'chi', targetIdx: aiChi.targetIdx, tileId, fromSeat: seatIdx, chiOpt: aiChi.chiOptions[0] };
          round.phase = 'ai_claim_delay';
          round.aiTimer = randomAiClaimTime();
          pushCloudSnapshot({ kind: 'discard', tileId, fromSeat: seatIdx });
          return;
        }
      }

      const nxt = nextActiveSeat(seatIdx);
      if (nxt === -1) {
        finishRoundDraw();
        return;
      }
      round.turn = nxt;
      drawForSeat(nxt, false, false, { kind: 'discard', tileId, fromSeat: seatIdx });
    }

    function recordWinnerAndCheckEnd(seat, hand, melds, isSelfDraw, tingCount, extra = {}) {
      const fromSeatIdx = !isSelfDraw && round.lastDiscard ? round.lastDiscard.fromSeat : -1;
      const isDealerInvolved = seat.isDealer || (fromSeatIdx >= 0 && round.seats[fromSeatIdx].isDealer);
      const isHaidi = round.wall.length <= round.wallLimit + round.seats.length;
      const postWinBaoTile = (round.ruleset === 'liaoyang' && round.wall.length > 0)
        ? round.wall.pop()
        : -1;

      const isKongWin = Boolean(isSelfDraw && round.lastActionWasKong);
      const win = mj.analyzeWin(hand, melds, round.wildId, isSelfDraw, round.ruleset, tingCount, seat.dingque, {
        ...extra,
        discardedHun: seat.discardedHun,
        jiTiles: round.jiQiangTiles,
        jiQiangTiles: round.jiQiangTiles,
        isDealerInvolved,
        isWinnerDealer: seat.isDealer,
        isKongWin,
        isHaidi,
        postWinBaoTile
      });
      if (!win) return;

      if (seat.isHuman) audio.hu();
      else audio.lose();
      audio.announceAction(isKongWin ? 'gangkai' : (isSelfDraw ? 'zimo' : 'hu'));
      platform.vibrateLight();
      seat.won = true;

      // 坐庄流转：庄家胡连庄，闲家胡下家上庄
      nextDealerIdx = seat.isDealer ? round.dealerIdx : (round.dealerIdx + 1) % round.seats.length;

      // 全玩法真实零和积分结算（结合包厢倍率 1x/2x/5x；辽阳、贾家湾均为胡三家/输三家；辽阳额外叠加各输家亮出副露番）
      const cfg = mj.RULESETS[round.ruleset];
      const stakeMult = (round && round.stakeMult) || 1;
      const unitStake = ((round.ruleset === 'jiajiawan' && win.baseCoins !== undefined)
        ? win.baseCoins
        : win.coins) * stakeMult;
      const payers = round.seats.filter((s) => s.idx !== seat.idx && (!cfg.bloodBattle || !s.won));
      const activeOthers = payers.length > 0 ? payers : round.seats.filter((s) => s.idx !== seat.idx);

      let netWinCoins = 0;
      let settlementNote = '';
      const loserDetails = {};

      if (round.ruleset === 'liaoyang') {
        if (!isSelfDraw && fromSeatIdx >= 0 && match && match.players[fromSeatIdx]) {
          match.players[fromSeatIdx].chucks += 1;
        }
        activeOthers.forEach((p) => {
          let pFan = win.fan;
          const extraTags = [];
          if (!isSelfDraw && p.idx === fromSeatIdx) {
            pFan += 1;
            extraTags.push('点炮+1');
          }
          if (!seat.isDealer && p.isDealer) {
            pFan += 1;
            extraTags.push('庄+1');
          }
          const exposed = mj.calcLiaoyangExposedMeldFan(p.melds, round.jiQiangTiles);
          if (exposed.fan > 0) {
            pFan += exposed.fan;
            extraTags.push(...exposed.tags);
          }
          const { coins: rawStake } = mj.calcLiaoyangFanCoins(pFan, isKongWin, win.baoCoins || 0);
          const paid = transferBeans(p, seat, rawStake * stakeMult);
          netWinCoins += paid;
          loserDetails[p.idx] = { fan: pFan, pay: paid, tags: extraTags };
        });
        if (!isSelfDraw && fromSeatIdx >= 0) {
          const chucker = round.seats[fromSeatIdx];
          settlementNote = `${chucker.name}点炮(多1番) · 胡${activeOthers.length}家(含亮牌番) 共赢 +${netWinCoins}豆`;
        } else {
          settlementNote = `自摸胡${activeOthers.length}家(含各家亮牌番) · 共赢 +${netWinCoins}豆`;
        }
      } else if (round.ruleset === 'jiajiawan') {
        if (!isSelfDraw && fromSeatIdx >= 0 && match && match.players[fromSeatIdx]) {
          match.players[fromSeatIdx].chucks += 1;
        }
        activeOthers.forEach((p) => {
          const isChucker = !isSelfDraw && p.idx === fromSeatIdx;
          const pFan = win.fan + (isChucker ? 1 : 0);
          const extraTags = isChucker ? ['点炮+1'] : [];
          const { baseCoins: rawStake } = mj.calcJiajiawanFanCoins(pFan, isKongWin);
          const paid = transferBeans(p, seat, rawStake * stakeMult);
          netWinCoins += paid;
          loserDetails[p.idx] = { fan: pFan, pay: paid, tags: extraTags };
        });
        if (!isSelfDraw && fromSeatIdx >= 0) {
          const chucker = round.seats[fromSeatIdx];
          settlementNote = `${chucker.name}点炮(多1番) · 其余${activeOthers.length}家均输 共赢 +${netWinCoins}豆`;
        } else {
          settlementNote = `自摸 ${activeOthers.length}家各付${unitStake}豆 · 共赢 +${netWinCoins}豆`;
        }
      } else if (!isSelfDraw && fromSeatIdx >= 0) {
        const payer = round.seats[fromSeatIdx];
        if (match && match.players[payer.idx]) match.players[payer.idx].chucks += 1;
        netWinCoins = transferBeans(payer, seat, unitStake);
        loserDetails[payer.idx] = { fan: win.fan, pay: netWinCoins, tags: ['点炮'] };
        settlementNote = `${payer.name} 点炮赔付 · 本局胡牌 +${netWinCoins}豆`;
      } else {
        activeOthers.forEach((p) => {
          const paid = transferBeans(p, seat, unitStake);
          netWinCoins += paid;
          loserDetails[p.idx] = { fan: win.fan, pay: paid, tags: [] };
        });
        settlementNote = `自摸 ${activeOthers.length}家各付${unitStake}豆 · 共赢 +${netWinCoins}豆`;
      }

      if (match && match.players[seat.idx]) {
        match.players[seat.idx].wins += 1;
        if (isSelfDraw) match.players[seat.idx].selfDraws += 1;
        match.players[seat.idx].maxFan = Math.max(match.players[seat.idx].maxFan || 0, win.fan || 1);
        if (round.ruleset === 'liaoyang' && Array.isArray(round.jiQiangTiles) && round.jiQiangTiles.length > 0) {
          const allWinTiles = [...hand, ...mj.getMeldTiles(melds)];
          match.players[seat.idx].jiCount = (match.players[seat.idx].jiCount || 0) + allWinTiles.filter((t) => round.jiQiangTiles.includes(t)).length;
        }
      }
      const newlyUnlocked = checkAndUnlockCodex(win, hand, melds, isKongWin, seat);
      if (seat.idx === 0 && !round.hotseat) {
        save.stars += 1;
        save.wins += 1;
        addTaskProgress('win_1', 1);
        persist();
        if (typeof platform.reportWxCloudScore === 'function') platform.reportWxCloudScore(save.beans, save.wins);
      }
      addTaskProgress('play_1', 1);
      spawnBurst(W / 2, H / 2, '#fde047', 34);
      round.winners.push({
        seat,
        hand: mj.sortHand(hand, round.wildId, seat.dingque),
        melds: [...melds],
        ...win,
        coins: netWinCoins,
        settlementNote,
        loserDetails,
        newlyUnlocked
      });

      const activeLeft = round.seats.filter((s) => !s.won).length;
      if (!cfg.bloodBattle || activeLeft <= 1) {
        if (!round.roundCounted && match) {
          match.completedRounds += 1;
          round.roundCounted = true;
        }
        round.winResult = round.winners[0];
        triggerWinCinematic(win, seat, isSelfDraw, isKongWin, newlyUnlocked);
        screen = 'round_end';
        pushCloudSnapshot({ kind: 'hu', winnerIdx: seat.idx, isSelfDraw, isKongWin });
      } else {
        setBubble(seat, `🎉 胡啦 ${win.fan}番!`);
        round.bannerText = `🎉 ${seat.name} 胡牌 (${win.fan}番 ${win.tags[0]})，余家血战继续！`;
        round.bannerTimer = 3.0;
        const nxt = nextActiveSeat(seat.idx);
        round.turn = nxt;
        drawForSeat(nxt, false, false, { kind: 'hu', winnerIdx: seat.idx, isSelfDraw, isKongWin });
      }
    }

    function executeHumanHu(isSelfDraw, extra = {}) {
      const me = round.seats[round.activeHumanSeat];
      const fullHand = isSelfDraw ? me.hand : [...me.hand, round.lastDiscard.tileId];
      if (!isSelfDraw && round.lastDiscard) {
        round.seats[round.lastDiscard.fromSeat].discards.pop();
        popLastDiscardFromHistory(round.lastDiscard.fromSeat, round.lastDiscard.tileId);
      }
      const baseHand = isSelfDraw ? me.hand.slice(0, -1) : me.hand;
      const tings = mj.getTingDetails(baseHand, me.melds, round.wildId, round.ruleset, me.dingque, {
        discardedHun: me.discardedHun,
        jiTiles: round.jiQiangTiles,
        jiQiangTiles: round.jiQiangTiles
      });
      recordWinnerAndCheckEnd(me, fullHand, me.melds, isSelfDraw, tings.length || 1, extra);
    }

    function executeHumanChi(chiOpt) {
      const me = round.seats[round.activeHumanSeat];
      if (me && me.idx === 0) addTaskProgress('meld_2', 1);
      const { tileId, fromSeat } = round.lastDiscard;
      round.seats[fromSeat].discards.pop();
      popLastDiscardFromHistory(fromSeat, tileId);
      chiOpt.use.forEach((u) => {
        const idx = me.hand.indexOf(u);
        if (idx >= 0) me.hand.splice(idx, 1);
      });
      me.justDrew = false;
      me.hand = mj.sortHand(me.hand, round.wildId, me.dingque);
      me.melds.push({ type: 'chi', tile: tileId, count: 3, tiles: [...chiOpt.tiles], concealed: false });
      if (audio.chi) audio.chi(); else audio.pong();
      audio.announceAction('chi');
      setBubble(me, `🍃 吃 ${mj.getTileName(tileId)}!`);
      round.turn = me.idx;
      round.phase = 'player_discard';
      round.selectedTileIdx = -1;
      resetTurnTimer(TURN_TIMEOUT_SEC);
      pushCloudSnapshot({ kind: 'chi' });
    }

    function executeHumanPongOrKong(isKong) {
      const me = round.seats[round.activeHumanSeat];
      const { tileId, fromSeat } = round.lastDiscard;
      const discarder = round.seats[fromSeat];
      discarder.discards.pop();
      popLastDiscardFromHistory(fromSeat, tileId);
      const need = isKong ? 3 : 2;
      let removed = 0;
      me.hand = me.hand.filter((id) => {
        if (id === tileId && removed < need) {
          removed += 1;
          return false;
        }
        return true;
      });
      me.justDrew = false;
      me.hand = mj.sortHand(me.hand, round.wildId, me.dingque);
      const count = isKong ? 4 : 3;
      me.melds.push({
        type: isKong ? 'kong' : 'pong',
        tile: tileId,
        count,
        tiles: new Array(count).fill(tileId),
        concealed: false
      });
      if (isKong) {
        audio.kong();
        audio.announceAction('kong');
      } else {
        audio.pong();
        audio.announceAction('pong');
      }

      if (isKong) {
        const kongUnit = 8 * ((round && round.stakeMult) || 1); // 明杠由点杠家赔付（乘场次倍率）
        const got = transferBeans(discarder, me, kongUnit);
        setBubble(me, `⚡ 明杠 +${got}分!`);
        round.turn = me.idx;
        drawForSeat(me.idx, false, true, { kind: 'kong' });
      } else {
        setBubble(me, '✨ 碰！');
        round.turn = me.idx;
        round.phase = 'player_discard';
        round.selectedTileIdx = -1;
        resetTurnTimer(TURN_TIMEOUT_SEC);
        pushCloudSnapshot({ kind: 'pong' });
      }
    }

    function executeSpecialKong(opt) {
      const me = round.seats[round.activeHumanSeat];
      const needDraw = opt.tiles.length >= 4;
      if (needDraw && round.wall.length <= round.wallLimit) {
        round.bannerText = '⚠️ 牌墙已达荒庄底线，无法补牌开杠';
        round.bannerTimer = 2.2;
        return;
      }
      opt.tiles.forEach((t) => {
        const idx = me.hand.indexOf(t);
        if (idx >= 0) me.hand.splice(idx, 1);
      });
      me.justDrew = false;
      me.hand = mj.sortHand(me.hand, round.wildId, me.dingque);
      const isAnKong = Boolean(opt.concealed);
      me.melds.push({
        type: opt.type,
        tile: opt.tiles[0],
        count: opt.tiles.length,
        tiles: [...opt.tiles],
        concealed: isAnKong
      });
      const perOpp = (round.ruleset === 'jiajiawan' ? (isAnKong ? 8 : 4) : 6) * ((round && round.stakeMult) || 1);
      let totalGot = 0;
      round.seats.forEach((s) => {
        if (s.idx !== me.idx && !s.won) totalGot += transferBeans(s, me, perOpp);
      });
      audio.kong();
      audio.announceAction(isAnKong ? 'angang' : 'kong');
      setBubble(me, `${opt.label} +${totalGot}分!`);
      round.bannerText = `⚡ ${me.name} 亮出 ${opt.label}（各家计${perOpp}分 · 共+${totalGot}分）${needDraw ? '并补牌' : '，请打出一张牌'}！`;
      round.bannerTimer = 3.2;
      // 4张旋风杠(东西南北)移除4张需补1张牌(14-4+1=11)；3张喜杠(中发白)移除3张已剩11张(3k+2)，绝不多补牌防相公！
      if (needDraw) {
        drawForSeat(me.idx, false, true, { kind: 'kong' });
      } else {
        round.turn = me.idx;
        round.phase = 'player_discard';
        round.selectedTileIdx = -1;
        resetTurnTimer(TURN_TIMEOUT_SEC);
        pushCloudSnapshot({ kind: 'kong' });
      }
    }

    function getConcealedKongTiles(hand, wildId, dingqueSuit = null) {
      const counts = {};
      const res = [];
      for (const id of hand) {
        if (id === wildId) continue;
        if (dingqueSuit && mj.getSuit(id) === dingqueSuit) continue;
        counts[id] = (counts[id] || 0) + 1;
        if (counts[id] === 4) res.push(id);
      }
      return res;
    }

    function getAddKongTiles(hand, melds, wildId, dingqueSuit = null) {
      if (!Array.isArray(melds) || melds.length === 0) return [];
      const pongSet = new Set();
      for (const m of melds) {
        if (m.type === 'pong' && typeof m.tile === 'number') pongSet.add(m.tile);
      }
      if (pongSet.size === 0) return [];
      const res = [];
      for (const id of hand) {
        if (id === wildId) continue;
        if (dingqueSuit && mj.getSuit(id) === dingqueSuit) continue;
        if (pongSet.has(id) && !res.includes(id)) res.push(id);
      }
      return res;
    }

    function executeConcealedKong(tileId, seatIdx = -1) {
      const me = round.seats[seatIdx >= 0 ? seatIdx : round.activeHumanSeat];
      if (!me || round.wall.length <= round.wallLimit) return;
      if (me.hand.filter((id) => id === tileId).length < 4) return;
      me.hand = me.hand.filter((id) => id !== tileId);
      me.justDrew = false;
      me.hand = mj.sortHand(me.hand, round.wildId, me.dingque);
      me.melds.push({ type: 'kong', tile: tileId, count: 4, tiles: [tileId, tileId, tileId, tileId], concealed: true });
      const perOpp = 8 * ((round && round.stakeMult) || 1); // 暗杠在场其余各家计分（乘场次倍率）
      let totalGot = 0;
      round.seats.forEach((s) => {
        if (s.idx !== me.idx && !s.won) totalGot += transferBeans(s, me, perOpp);
      });
      audio.kong();
      audio.announceAction('angang');
      // 暗杠不对其他玩家暴露牌面名称
      setBubble(me, `⚡ 暗杠 +${totalGot}分!`);
      round.turn = me.idx;
      drawForSeat(me.idx, false, true, { kind: 'angang' });
    }

    function executeAddKong(tileId, seatIdx = -1) {
      const me = round.seats[seatIdx >= 0 ? seatIdx : round.activeHumanSeat];
      if (!me || round.wall.length <= round.wallLimit) return;
      const handIdx = me.hand.indexOf(tileId);
      const meld = me.melds.find((m) => m.type === 'pong' && m.tile === tileId);
      if (handIdx < 0 || !meld) return;
      me.hand.splice(handIdx, 1);
      me.justDrew = false;
      me.hand = mj.sortHand(me.hand, round.wildId, me.dingque);
      meld.type = 'kong';
      meld.count = 4;
      meld.tiles = [tileId, tileId, tileId, tileId];
      meld.concealed = false;
      meld.isAddKong = true;
      const activeOppCount = round.seats.filter((s) => s.idx !== me.idx && !s.won).length;
      const perOpp = (activeOppCount <= 1 ? 8 : 4) * ((round && round.stakeMult) || 1); // 补杠（明杠）乘场次倍率
      let totalGot = 0;
      round.seats.forEach((s) => {
        if (s.idx !== me.idx && !s.won) totalGot += transferBeans(s, me, perOpp);
      });
      audio.kong();
      audio.announceAction('bugang');
      setBubble(me, `⚡ 补杠${mj.getTileName(tileId)} +${totalGot}分!`);
      round.turn = me.idx;
      drawForSeat(me.idx, false, true, { kind: 'bugang' });
    }

    function finishRoundDraw() {
      // 黄庄：庄家连庄，零和结算不凭空增减豆
      if (round) {
        nextDealerIdx = round.dealerIdx;
        if (!round.roundCounted && match) {
          match.completedRounds += 1;
          round.roundCounted = true;
        }
      }
      if (round.winners.length > 0) {
        round.winResult = round.winners[0];
      } else {
        audio.drawRound();
        round.winResult = {
          isDraw: true,
          coins: 0,
          drawReason: round.ruleset === 'liaoyang'
            ? `剩余 ${round.wall.length} 张触发黄庄（底线 ${round.wallLimit} 张），庄家连庄！`
            : '牌墙摸空，和气荒庄（本局各家豆数不变）！'
        };
      }
      screen = 'round_end';
      pushCloudSnapshot({ kind: 'draw_round' });
    }

    // ==================== 主更新循环（含 AI 与 托管） ====================
    function update(dt) {
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 180 * dt;
        p.life -= dt;
        if (p.life <= 0) particles.splice(i, 1);
      }
      for (let i = floatTexts.length - 1; i >= 0; i--) {
        floatTexts[i].y -= 26 * dt;
        floatTexts[i].life -= dt;
        if (floatTexts[i].life <= 0) floatTexts.splice(i, 1);
      }

      // 抛物线飞行互动道具（玫瑰/鸡蛋/番茄/比心）动画更新
      for (let i = flyingProps.length - 1; i >= 0; i--) {
        const fp = flyingProps[i];
        fp.t += dt;
        fp.trailAcc += dt;
        const prop = THROW_PROPS.find((p) => p.id === fp.propId) || THROW_PROPS[0];
        const fromPos = getSeatAvatarPos(fp.fromSeat);
        const toPos = getSeatAvatarPos(fp.toSeat);
        const u = Math.min(1, fp.t / fp.dur);
        const cx = (fromPos.x + toPos.x) * 0.5;
        const cy = Math.min(fromPos.y, toPos.y) - (fp.arcLift || 108);
        const targetX = toPos.x + (fp.scatterX || 0);
        const targetY = toPos.y + (fp.scatterY || 0);
        const px = (1 - u) * (1 - u) * fromPos.x + 2 * (1 - u) * u * cx + u * u * targetX;
        const py = (1 - u) * (1 - u) * fromPos.y + 2 * (1 - u) * u * cy + u * u * targetY;
        if (fp.trailAcc >= 0.032) {
          fp.trailAcc = 0;
          particles.push({
            x: px + (Math.random() - 0.5) * 6,
            y: py + (Math.random() - 0.5) * 6,
            vx: (Math.random() - 0.5) * 28,
            vy: (Math.random() - 0.5) * 28,
            r: 2.4 + Math.random() * 1.8,
            color: prop.colors[Math.floor(Math.random() * prop.colors.length)],
            life: 0.28,
            maxLife: 0.28
          });
        }
        if (fp.t >= fp.dur) {
          flyingProps.splice(i, 1);
          if (typeof audio.propHit === 'function') audio.propHit(fp.propId);
          else audio.emote();
          // 统计本场被砸道具数据（用于局末搞笑战报称号）
          if (match && match.players[fp.toSeat]) {
            match.players[fp.toSeat].propsReceived = (match.players[fp.toSeat].propsReceived || 0) + 1;
            if (fp.propId === 'egg' || fp.propId === 'tomato') {
              match.players[fp.toSeat].eggsReceived = (match.players[fp.toSeat].eggsReceived || 0) + 1;
            } else if (fp.propId === 'rose' || fp.propId === 'heart') {
              match.players[fp.toSeat].rosesReceived = (match.players[fp.toSeat].rosesReceived || 0) + 1;
            }
          }
          if (fp.propId === 'freeze') {
            frozenTimers[fp.toSeat] = 3.2;
          }
          if (fp.propId === 'alarm' || fp.propId === 'firecracker') {
            screenShake = Math.max(screenShake, 0.16);
          }
          // 在目标头像处触发击中爆裂/绽放动画（绝不显示在发送者自己这里）
          prop.colors.forEach((col) => spawnBurst(targetX, targetY, col, fp.propId === 'firecracker' ? 12 : 7));
          propImpacts.push({
            seatIdx: fp.toSeat,
            propId: fp.propId,
            combo: fp.combo || 1,
            scatterX: (fp.scatterX || 0) * 0.5,
            scatterY: (fp.scatterY || 0) * 0.5,
            t: 0,
            dur: fp.propId === 'freeze' ? 3.2 : 1.5
          });
          if (propImpacts.length > 14) propImpacts.shift();
          if (fp.triggerAiReply && round && round.seats[fp.toSeat] && !round.seats[fp.toSeat].isHuman) {
            const targetSeat = round.seats[fp.toSeat];
            const prof = AI_PROFILES.find((ap) => targetSeat.name.startsWith(ap.name)) || AI_PROFILES[0];
            setBubble(targetSeat, fp.combo >= 3 ? `别连砸啦! ×${fp.combo} 😵` : prop.reply);
            // 记仇/性格化 AI 反砸道具或暖心回礼！
            const alreadyQueued = aiRetaliationQueue.some((q) => q.fromSeat === fp.toSeat && q.toSeat === fp.fromSeat);
            if (!alreadyQueued && (prop.kind === 'prank' || Math.random() < 0.72)) {
              aiRetaliationQueue.push({
                fromSeat: fp.toSeat,
                toSeat: fp.fromSeat,
                propId: prop.kind === 'prank' ? prof.counterPrank : prof.counterGift,
                msg: prop.kind === 'prank' ? prof.retaliateMsg : prof.giftMsg,
                delay: 0.95 + Math.random() * 0.65
              });
            }
          }
        }
      }

      // 处理 AI 记仇反砸 / 回礼队列
      for (let i = aiRetaliationQueue.length - 1; i >= 0; i--) {
        const ret = aiRetaliationQueue[i];
        ret.delay -= dt;
        if (ret.delay <= 0) {
          aiRetaliationQueue.splice(i, 1);
          if (round && screen === 'playing' && round.seats[ret.fromSeat] && round.seats[ret.toSeat]) {
            setBubble(round.seats[ret.fromSeat], ret.msg);
            launchThrowProp(ret.fromSeat, ret.toSeat, ret.propId, false, 1);
          }
        }
      }

      // 更新冰冻计时、屏幕震动与大牌胡牌特效计时
      Object.keys(frozenTimers).forEach((k) => {
        frozenTimers[k] = Math.max(0, frozenTimers[k] - dt);
        if (frozenTimers[k] === 0) delete frozenTimers[k];
      });
      if (screenShake > 0) screenShake = Math.max(0, screenShake - dt);
      if (winCinematic) {
        winCinematic.t += dt;
        if (winCinematic.t >= winCinematic.dur) winCinematic = null;
      }
      // 幸运大转盘缓动旋转动画
      if (wheelState.spinning) {
        wheelState.t += dt;
        const u = Math.min(1, wheelState.t / wheelState.dur);
        const ease = 1 - Math.pow(1 - u, 3);
        wheelState.angle = wheelState.startAngle + (wheelState.targetAngle - wheelState.startAngle) * ease;
        if (u >= 1) {
          wheelState.spinning = false;
          const prize = WHEEL_SLICES[wheelState.prizeIdx] || WHEEL_SLICES[0];
          save.beans += prize.pts;
          persist();
          if (typeof platform.reportWxCloudScore === 'function') platform.reportWxCloudScore(save.beans, save.wins);
          wheelState.lastPrizeText = `🎉 恭喜转中 +${prize.pts} 积分！`;
          audio.hu();
          spawnBurst(W / 2, H / 2, '#fde047', 30);
          platform.showToast(`🎡 幸运转盘中奖 +${prize.pts} 积分！`);
        }
      }

      if (propCombo.timer > 0) {
        propCombo.timer = Math.max(0, propCombo.timer - dt);
        if (propCombo.timer === 0) propCombo.count = 0;
      }

      // 周期性同步云端在线心跳 + 检查好友申请与实时局内邀请弹窗
      socialPollTimer -= dt;
      if (socialPollTimer <= 0) {
        socialPollTimer = 8.0;
        refreshSocialData();
      }

      for (let i = propImpacts.length - 1; i >= 0; i--) {
        propImpacts[i].t += dt;
        if (propImpacts[i].t >= propImpacts[i].dur) propImpacts.splice(i, 1);
      }

      if (inviteRoom && inviteRoom.toastTimer > 0) {
        inviteRoom.toastTimer = Math.max(0, inviteRoom.toastTimer - dt);
      }

      // ⚡ 快速匹配 5 秒实时倒计时：满 5 秒未凑齐 4 名真人则自动补位 AI 并开局
      if (screen === 'matching' && matchmaking) {
        if (matchmaking.phase === 'searching') {
          matchmaking.elapsed += dt;
          if (matchmaking.elapsed >= matchmaking.maxWait) {
            if (!matchmaking.cloudReady || matchmaking.isHost) {
              const aiPool = [AI_PROFILES[1], AI_PROFILES[0], AI_PROFILES[2]];
              let aiIdx = 0;
              let addedAi = 0;
              matchmaking.seats = matchmaking.seats.map((s) => {
                if (s) return s;
                const prof = aiPool[aiIdx % aiPool.length];
                aiIdx += 1;
                addedAi += 1;
                return { id: '', name: `${prof.name}(AI)`, avatar: prof.avatar, avatarUrl: '', isAI: true };
              });
              matchmaking.phase = 'launching';
              matchmaking.launchTimer = 0.75;
              matchmaking.statusText = addedAi > 0
                ? `⏱ 已等待 5 秒，${addedAi} 位 AI 牌友火速补位，即将开局！`
                : '🎉 4 位牌友已就位，即将开局！';
              audio.join();
            } else if (matchmaking.elapsed >= matchmaking.maxWait + 2.5) {
              // 云端访客若房主异常掉线超时未开局，兜底切单人AI桌避免永久卡等待
              matchmaking.cloudReady = false;
              matchmaking.isHost = true;
              const aiPool = [AI_PROFILES[1], AI_PROFILES[0], AI_PROFILES[2]];
              let aiIdx = 0;
              matchmaking.seats = matchmaking.seats.map((s, i) => {
                if (i === 0) return { id: save.profile.id, name: save.profile.name, avatar: save.profile.avatar, avatarUrl: save.profile.avatarUrl || '', isAI: false };
                const prof = aiPool[aiIdx % aiPool.length];
                aiIdx += 1;
                return { id: '', name: `${prof.name}(AI)`, avatar: prof.avatar, avatarUrl: '', isAI: true };
              });
              matchmaking.phase = 'launching';
              matchmaking.launchTimer = 0.6;
              matchmaking.statusText = '⏱ 匹配超时，已为您补齐 AI 牌友开局！';
              audio.join();
            }
          }
        } else if (matchmaking.phase === 'launching') {
          matchmaking.launchTimer -= dt;
          if (matchmaking.launchTimer <= 0) {
            launchMatchedGame();
          }
        }
        return;
      }

      if (screen !== 'playing' || !round) return;

      if (round.bannerTimer > 0) round.bannerTimer = Math.max(0, round.bannerTimer - dt);
      for (const s of round.seats) {
        if (s.bubbleTimer > 0) s.bubbleTimer = Math.max(0, s.bubbleTimer - dt);
      }

      // 云联机访客不本地跑 AI 与托管逻辑，由房主权威驱动并下发状态（仅平滑递减视觉倒计时）
      if (guestPendingAction) {
        guestPendingTimer -= dt;
        if (guestPendingTimer <= 0) guestPendingAction = false;
      }
      if (isCloudGuest()) {
        if ((round.phase === 'player_discard' || round.phase === 'claim_prompt' || round.phase === 'dingque') && round.turnCountdown > 0) {
          round.turnCountdown = Math.max(0, round.turnCountdown - dt);
        }
        return;
      }

      // 统一托管代打逻辑（支持本机主动/超时托管，以及云联机掉线访客自动代打，绝不卡死全桌！）
      function runAutoPlayForSeat(seatIdx) {
        const seat = round.seats[seatIdx];
        if (!seat || seat.won) return;
        round.activeHumanSeat = seatIdx;
        if (round.phase === 'dingque') {
          confirmHumanDingque(mj.pickRecommendedDingque(seat.hand), seatIdx);
          return;
        }
        if (round.phase === 'player_discard') {
          if (mj.canHu(seat.hand, round.wildId, seat.dingque, { rulesetId: round.ruleset, melds: seat.melds, discardedHun: seat.discardedHun, isSelfDraw: true })) {
            executeHumanHu(true);
            return;
          }
          const spKongs = mj.getSpecialKongOptions(seat.hand, round.ruleset, {
            isOpeningTurn: (seat.discards || []).length === 0,
            wildId: round.wildId
          }).filter((opt) => opt.tiles.length < 4 || round.wall.length > round.wallLimit);
          if (spKongs.length > 0) {
            executeSpecialKong(spKongs[0]);
            return;
          }
          if (round.wall.length > round.wallLimit) {
            const addKongs = getAddKongTiles(seat.hand, seat.melds, round.wildId, seat.dingque);
            if (addKongs.length > 0) {
              executeAddKong(addKongs[0], seatIdx);
              return;
            }
            const kongTiles = getConcealedKongTiles(seat.hand, round.wildId, seat.dingque);
            if (kongTiles.length > 0) {
              executeConcealedKong(kongTiles[0], seatIdx);
              return;
            }
          }
          const dId = mj.chooseAIDiscard(seat.hand, seat.melds, round.wildId, round.ruleset, seat.dingque);
          const idx = seat.hand.indexOf(dId);
          discardTile(seatIdx, idx >= 0 ? idx : seat.hand.length - 1);
        } else if (round.phase === 'claim_prompt') {
          if (round.claimOptions.canHu) executeHumanHu(false);
          else if (round.claimOptions.canKong) executeHumanPongOrKong(true);
          else if (round.claimOptions.canPong) executeHumanPongOrKong(false);
          else if (round.claimOptions.chiOptions && round.claimOptions.chiOptions.length > 0 && !mj.hasOpenDoor(seat.melds)) {
            executeHumanChi(round.claimOptions.chiOptions[0]);
          } else {
            const nxt = nextActiveSeat(round.lastDiscard.fromSeat);
            round.turn = nxt;
            drawForSeat(nxt);
          }
        }
      }

      // 人类玩家回合：超时掉线检测 + 托管自动代打
      if ((round.phase === 'dingque' || round.phase === 'player_discard' || round.phase === 'claim_prompt') && round.handoffTarget < 0) {
        const activeIdx = round.phase === 'dingque' ? 0 : (round.activeHumanSeat >= 0 ? round.activeHumanSeat : 0);
        const activeSeat = round.seats[activeIdx];
        if (activeSeat && activeSeat.isHuman && !activeSeat.won) {
          const isSeatAuto = (activeIdx === 0 && round.autoPlay) || (activeIdx > 0 && Boolean(activeSeat.disconnectedAuto));
          if (isSeatAuto) {
            round.autoTimer -= dt;
            if (round.autoTimer <= 0) {
              runAutoPlayForSeat(activeIdx);
              return;
            }
          } else {
            round.turnCountdown = Math.max(0, (typeof round.turnCountdown === 'number' ? round.turnCountdown : TURN_TIMEOUT_SEC) - dt);
            if (round.turnCountdown <= 5 && round.turnCountdown > 0) {
              const secInt = Math.ceil(round.turnCountdown);
              if (secInt !== round.lastWarnSec) {
                round.lastWarnSec = secInt;
                if (!round.cloudOnline || activeIdx === round.mySeatIdx) audio.tileTap();
              }
            }
            if (round.turnCountdown <= 0) {
              // 超时未操作视为掉线，自动切入托管代打！
              if (activeIdx === 0) {
                round.autoPlay = true;
                round.timedOutAuto = true;
                round.autoTimer = 0.2;
                round.bannerText = '⏰ 超时未操作，已视为掉线并自动托管！（点下方随时取消）';
                round.bannerTimer = 4.5;
                setBubble(activeSeat, '🤖 超时托管');
              } else {
                activeSeat.disconnectedAuto = true;
                round.autoTimer = 0.2;
                round.bannerText = `⏰ ${activeSeat.name} 长时间未操作，已自动代打托管！`;
                round.bannerTimer = 4.0;
                setBubble(activeSeat, '📡 超时托管');
                pushCloudSnapshot();
              }
              return;
            }
          }
        }
      }

      // AI 响应碰/杠/吃/胡前的真人感反应停顿
      if (round.phase === 'ai_claim_delay' && round.pendingAiClaim) {
        round.aiTimer -= dt;
        if (round.aiTimer <= 0) {
          const cl = round.pendingAiClaim;
          round.pendingAiClaim = null;
          const ai = round.seats[cl.targetIdx];
          const fromSeat = round.seats[cl.fromSeat];
          if (!ai || !fromSeat) return;
          if (cl.kind === 'hu') {
            fromSeat.discards.pop();
            popLastDiscardFromHistory(cl.fromSeat, cl.tileId);
            recordWinnerAndCheckEnd(ai, [...ai.hand, cl.tileId], ai.melds, false, 2);
          } else if (cl.kind === 'kong') {
            let rem = 0;
            ai.hand = ai.hand.filter((id) => {
              if (id === cl.tileId && rem < 3) { rem += 1; return false; }
              return true;
            });
            fromSeat.discards.pop();
            popLastDiscardFromHistory(cl.fromSeat, cl.tileId);
            ai.melds.push({ type: 'kong', tile: cl.tileId, count: 4, tiles: [cl.tileId, cl.tileId, cl.tileId, cl.tileId], concealed: false });
            const kongMult = (round && round.stakeMult) || 1;
            const got = transferBeans(fromSeat, ai, 8 * kongMult);
            audio.kong();
            audio.announceAction('kong');
            setBubble(ai, `⚡ 明杠${mj.getTileName(cl.tileId)} +${got}分!`);
            round.turn = cl.targetIdx;
            drawForSeat(cl.targetIdx, false, true, { kind: 'kong' });
          } else if (cl.kind === 'pong') {
            let rem = 0;
            ai.hand = ai.hand.filter((id) => {
              if (id === cl.tileId && rem < 2) { rem += 1; return false; }
              return true;
            });
            fromSeat.discards.pop();
            popLastDiscardFromHistory(cl.fromSeat, cl.tileId);
            ai.melds.push({ type: 'pong', tile: cl.tileId, count: 3, tiles: [cl.tileId, cl.tileId, cl.tileId], concealed: false });
            audio.pong();
            audio.announceAction('pong');
            setBubble(ai, `✨ 碰${mj.getTileName(cl.tileId)}开门!`);
            round.turn = cl.targetIdx;
            round.phase = 'ai_think';
            round.aiTimer = randomAiThinkTime(-0.15);
            pushCloudSnapshot({ kind: 'pong' });
          } else if (cl.kind === 'chi' && cl.chiOpt) {
            fromSeat.discards.pop();
            popLastDiscardFromHistory(cl.fromSeat, cl.tileId);
            cl.chiOpt.use.forEach((u) => {
              const idx = ai.hand.indexOf(u);
              if (idx >= 0) ai.hand.splice(idx, 1);
            });
            ai.melds.push({ type: 'chi', tile: cl.tileId, count: 3, tiles: [...cl.chiOpt.tiles], concealed: false });
            if (audio.chi) audio.chi(); else audio.pong();
            audio.announceAction('chi');
            setBubble(ai, `🍃 吃${mj.getTileName(cl.tileId)}开门!`);
            round.turn = cl.targetIdx;
            round.phase = 'ai_think';
            round.aiTimer = randomAiThinkTime(-0.15);
            pushCloudSnapshot({ kind: 'chi' });
          }
        }
        return;
      }

      // AI 回合（支持自摸胡、补杠、暗杠与更像真人的自然思考节奏）
      if (round.phase === 'ai_think') {
        round.aiTimer -= dt;
        if (round.aiTimer <= 0) {
          const ai = round.seats[round.turn];
          if (mj.canHu(ai.hand, round.wildId, ai.dingque, { rulesetId: round.ruleset, melds: ai.melds, discardedHun: ai.discardedHun, isSelfDraw: true })) {
            recordWinnerAndCheckEnd(ai, ai.hand, ai.melds, true, 2);
            return;
          }
          if (round.wall.length > round.wallLimit) {
            const aiAddKongs = getAddKongTiles(ai.hand, ai.melds, round.wildId, ai.dingque);
            if (aiAddKongs.length > 0) {
              executeAddKong(aiAddKongs[0], ai.idx);
              return;
            }
            const aiConcealedKongs = getConcealedKongTiles(ai.hand, round.wildId, ai.dingque);
            if (aiConcealedKongs.length > 0) {
              executeConcealedKong(aiConcealedKongs[0], ai.idx);
              return;
            }
          }
          const dId = mj.chooseAIDiscard(ai.hand, ai.melds, round.wildId, round.ruleset, ai.dingque);
          const idx = ai.hand.indexOf(dId);
          discardTile(ai.idx, idx >= 0 ? idx : 0);
        }
      }
    }

    // ==================== 渲染 ====================
    function renderAll() {
      buttons = [];
      wxLoginRect = null;
      ctx.save();
      if (screenShake > 0) {
        const amp = Math.min(6, screenShake * 18);
        ctx.translate((Math.random() - 0.5) * amp * 2, (Math.random() - 0.5) * amp * 2);
      }
      const skin = render.drawTableBg(ctx, W, H, save.skin, save.tileBack);

      if (screen === 'menu') {
        drawMenu(skin);
      } else if (screen === 'matching') {
        drawMatchmakingScreen();
      } else if (screen === 'duo_lobby') {
        drawDuoLobby(skin);
      } else {
        drawGameTable(skin);
        if (round && round.phase === 'dingque') drawDingqueOverlay();
        if (round && round.hotseat && round.handoffTarget >= 0 && screen === 'playing') drawHandoffOverlay();
        if (screen === 'round_end' && !winCinematic) drawRoundEndModal(skin);
        if (screen === 'match_end') drawMatchEndModal();
      }

      if (incomingGameInvite && !showFriendsModal && !showRulesModal && !showShopModal && !showSettingsModal && !showWelfareModal && !showBailoutModal) {
        drawIncomingInviteBanner();
      }

      if (showRulesModal) {
        wxLoginRect = null;
        drawRulesModal();
      }
      if (showSettingsModal) {
        wxLoginRect = null;
        drawSettingsModal();
      }
      if (showFriendsModal) {
        wxLoginRect = null;
        drawFriendsModal();
      }
      if (showShopModal) {
        wxLoginRect = null;
        drawShopModal(skin);
      }
      if (showWelfareModal) {
        wxLoginRect = null;
        drawWelfareModal();
      }
      if (showBailoutModal) {
        wxLoginRect = null;
        drawBailoutModal();
      }

      // 同步微信原生透明授权按钮（仅当「微信登录」按钮当前可见且未登录时显示，离开页面自动销毁绝不挡点击）
      if (typeof platform.syncWxLoginButton === 'function') {
        platform.syncWxLoginButton(wxLoginRect, handleWxLoginSuccess);
      }

      for (const p of particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (screen === 'playing' && round) {
        drawPropEffects();
      }
      if (winCinematic) {
        drawWinCinematic();
      }
      ctx.restore();
    }

    function drawPropEffects() {
      // 1. 抛物线飞行中的道具
      for (const fp of flyingProps) {
        const prop = THROW_PROPS.find((p) => p.id === fp.propId) || THROW_PROPS[0];
        const fromPos = getSeatAvatarPos(fp.fromSeat);
        const toPos = getSeatAvatarPos(fp.toSeat);
        const u = Math.min(1, fp.t / fp.dur);
        const cx = (fromPos.x + toPos.x) * 0.5;
        const cy = Math.min(fromPos.y, toPos.y) - (fp.arcLift || 108);
        const targetX = toPos.x + (fp.scatterX || 0);
        const targetY = toPos.y + (fp.scatterY || 0);
        const px = (1 - u) * (1 - u) * fromPos.x + 2 * (1 - u) * u * cx + u * u * targetX;
        const py = (1 - u) * (1 - u) * fromPos.y + 2 * (1 - u) * u * cy + u * u * targetY;
        const scale = 1.0 + 0.45 * Math.sin(Math.PI * u);

        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(u * Math.PI * 3.5);
        ctx.shadowColor = prop.colors[0];
        ctx.shadowBlur = 14;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `${Math.round(28 * scale)}px sans-serif`;
        ctx.fillText(prop.icon, 0, 0);
        ctx.restore();
      }

      // 2. 命中目标头像的专属特效（鸡蛋蛋液飞溅 / 番茄红汁飞溅 / 玫瑰花瓣绽放 / 比心光环）
      for (const imp of propImpacts) {
        const prop = THROW_PROPS.find((p) => p.id === imp.propId) || THROW_PROPS[0];
        const pos = getSeatAvatarPos(imp.seatIdx);
        const u = Math.min(1, imp.t / imp.dur);
        const fade = u < 0.72 ? 1.0 : Math.max(0, (1.0 - u) / 0.28);
        const shake = u < 0.18 ? Math.sin(u * 95) * 4.5 : 0;
        const tx = pos.x + shake;
        const ty = pos.y;

        ctx.save();
        ctx.globalAlpha = fade;

        if (imp.propId === 'egg') {
          // 蛋清溅射 + 金黄蛋黄顺着头像缓慢滑落
          const drip = Math.min(14, u * 18);
          const popScale = Math.min(1.0, u / 0.12);
          ctx.translate(tx, ty + drip);
          ctx.scale(popScale, popScale);
          ctx.fillStyle = 'rgba(255, 253, 240, 0.92)';
          ctx.beginPath();
          ctx.ellipse(0, 2, 24, 17, 0.15, 0, Math.PI * 2);
          ctx.ellipse(-15, -6, 10, 7, -0.4, 0, Math.PI * 2);
          ctx.ellipse(16, 6, 9, 11, 0.3, 0, Math.PI * 2);
          ctx.ellipse(-8, 15, 7, 10, 0, 0, Math.PI * 2);
          ctx.fill();
          // 金黄蛋黄
          ctx.fillStyle = '#f59e0b';
          ctx.beginPath();
          ctx.arc(0, 1, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fde047';
          ctx.beginPath();
          ctx.arc(-1, 0, 7.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(-3.5, -2.5, 2.2, 0, Math.PI * 2);
          ctx.fill();
        } else if (imp.propId === 'tomato') {
          // 番茄红汁星形飞溅 + 滴落感
          const drip = Math.min(12, u * 16);
          const popScale = Math.min(1.0, u / 0.12);
          ctx.translate(tx, ty + drip);
          ctx.scale(popScale, popScale);
          ctx.fillStyle = 'rgba(220, 38, 38, 0.9)';
          for (let k = 0; k < 7; k++) {
            const ang = (k * Math.PI * 2) / 7;
            ctx.beginPath();
            ctx.ellipse(Math.cos(ang) * 14, Math.sin(ang) * 11, 9, 6, ang, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.beginPath();
          ctx.arc(0, 0, 15, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fca5a5';
          ctx.beginPath();
          ctx.arc(-4, -4, 3.2, 0, Math.PI * 2);
          ctx.fill();
        } else if (imp.propId === 'rose') {
          // 玫瑰盛放光环 + 环绕花瓣
          const ringR = 18 + u * 28;
          ctx.strokeStyle = '#fb7185';
          ctx.lineWidth = 2.5 * (1 - u * 0.6);
          ctx.beginPath();
          ctx.arc(tx, ty, ringR, 0, Math.PI * 2);
          ctx.stroke();

          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const roseSize = Math.round(28 + 10 * Math.sin(Math.min(1, u * 3) * Math.PI * 0.5));
          ctx.font = `${roseSize}px sans-serif`;
          ctx.fillText('🌹', tx, ty - u * 10);

          for (let k = 0; k < 6; k++) {
            const a = u * 3.2 + (k * Math.PI * 2) / 6;
            const rr = 22 + u * 18;
            ctx.fillStyle = k % 2 === 0 ? '#fb7185' : '#fda4af';
            ctx.beginPath();
            ctx.ellipse(tx + Math.cos(a) * rr, ty + Math.sin(a) * rr * 0.72, 4.5, 2.5, a, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (imp.propId === 'alarm') {
          // 催牌闹钟：剧烈左右摇晃 + 声波环扩散
          const ringShake = Math.sin(u * 110) * 7 * (1 - u * 0.5);
          for (let k = 0; k < 2; k++) {
            const rr = 18 + ((u * 2.2 + k * 0.5) % 1) * 28;
            ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.arc(tx, ty, rr, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = '32px sans-serif';
          ctx.fillText('⏰', tx + ringShake, ty - 2);
        } else if (imp.propId === 'freeze') {
          // 冰冻块：晶莹半透明冰块裹住头像 + 飘落雪花（持续 3.2 秒）
          const popScale = Math.min(1.0, u / 0.08);
          ctx.translate(tx, ty);
          ctx.scale(popScale, popScale);
          render.fillRR(ctx, -36, -24, 72, 48, 12, 'rgba(125, 211, 252, 0.42)', '#e0f2fe', 2.2);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(-24, -18); ctx.lineTo(-8, -6);
          ctx.moveTo(10, -18); ctx.lineTo(24, -4);
          ctx.moveTo(-26, 12); ctx.lineTo(-10, 18);
          ctx.stroke();
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = '15px sans-serif';
          ctx.fillText('❄️', -24, -16 + Math.sin(u * 12) * 3);
          ctx.fillText('❄️', 25, 14 + Math.cos(u * 12) * 3);
          ctx.fillText('🧊', 0, -2);
        } else if (imp.propId === 'firecracker') {
          // 放鞭炮：红金喜庆烟火礼花连续炸裂
          for (let k = 0; k < 8; k++) {
            const ang = (k * Math.PI * 2) / 8 + u * 2.4;
            const dist = 10 + u * 36;
            ctx.fillStyle = k % 2 === 0 ? '#ef4444' : '#fde047';
            ctx.beginPath();
            ctx.arc(tx + Math.cos(ang) * dist, ty + Math.sin(ang) * dist, 4.2 * (1 - u * 0.5), 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = `${Math.round(28 + 10 * Math.sin(u * Math.PI))}px sans-serif`;
          ctx.fillText('🧨', tx, ty - u * 8);
        } else {
          // 比心脉冲光环 + 上升飘浮爱心
          const ringR = 16 + u * 30;
          ctx.strokeStyle = '#f472b6';
          ctx.lineWidth = 2.5 * (1 - u * 0.6);
          ctx.beginPath();
          ctx.arc(tx, ty, ringR, 0, Math.PI * 2);
          ctx.stroke();

          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          for (let k = 0; k < 4; k++) {
            const ox = (k - 1.5) * 14;
            const oy = -6 - u * 32 - (k % 2) * 8;
            ctx.font = `${15 + (k % 2) * 4}px sans-serif`;
            ctx.fillText(k % 2 === 0 ? '💖' : '❤️', tx + ox, ty + oy);
          }
        }

        // 目标上方飘起短促命中文字（连击时高亮显示 ×N连击!）
        ctx.restore();
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const hitLabel = imp.combo && imp.combo >= 2 ? `${prop.hitTag} ×${imp.combo}连击!` : prop.hitTag;
        ctx.font = imp.combo && imp.combo >= 2 ? '900 13.5px sans-serif' : '800 12px sans-serif';
        ctx.fillStyle = '#0f172a';
        ctx.fillText(hitLabel, pos.x + (imp.scatterX || 0) + 1, pos.y - 26 - u * 16 + 1);
        ctx.fillStyle = imp.combo && imp.combo >= 2 ? '#fde047' : prop.colors[0];
        ctx.fillText(hitLabel, pos.x + (imp.scatterX || 0), pos.y - 26 - u * 16);
        ctx.restore();
      }
    }

    /**
     * 大牌胡牌全屏高光特效（支持点击跳过直达结算，支持 4 款可解锁特效风格与稀有图鉴解锁庆祝！）
     */
    function drawWinCinematic() {
      const wc = winCinematic;
      if (!wc) return;
      const u = Math.min(1, wc.t / wc.dur);
      const enter = Math.min(1, u / 0.18);
      const exit = u > 0.82 ? Math.max(0, (1 - u) / 0.18) : 1;
      const alpha = Math.min(enter, exit);

      ctx.save();
      ctx.globalAlpha = alpha * 0.78;
      ctx.fillStyle = '#070c18';
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = alpha;

      // 主题光效背景（经典金光 / 樱花漫天 / 青龙腾云 / 金元宝雨）
      const cx = W / 2;
      const cy = H / 2;
      if (wc.theme === 'dragon_fire') {
        for (let k = 0; k < 3; k++) {
          const r = 70 + ((u * 260 + k * 90) % 270);
          ctx.strokeStyle = k % 2 === 0 ? 'rgba(52, 211, 153, 0.55)' : 'rgba(56, 189, 248, 0.45)';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (wc.theme === 'sakura_rain') {
        for (let k = 0; k < 18; k++) {
          const px = ((k * 73 + u * 280) % (W + 60)) - 30;
          const py = ((k * 47 + u * 340) % (H + 40)) - 20;
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(u * 5 + k);
          ctx.fillStyle = k % 2 === 0 ? '#f472b6' : '#fbcfe8';
          ctx.beginPath();
          ctx.ellipse(0, 0, 9, 4.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      } else if (wc.theme === 'gold_rain') {
        for (let k = 0; k < 16; k++) {
          const px = (k * 61 + 35) % W;
          const py = ((k * 53 + u * 420) % (H + 60)) - 30;
          ctx.font = '24px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(k % 2 === 0 ? '🧧' : '✨', px, py);
        }
      } else {
        // 经典旋转金色光芒射线
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(u * 0.9);
        for (let k = 0; k < 12; k++) {
          ctx.rotate(Math.PI / 6);
          ctx.fillStyle = 'rgba(253, 224, 71, 0.14)';
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(-24, -320);
          ctx.lineTo(24, -320);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      // 中央大印横幅（砸落缩放感）
      const slamScale = u < 0.16 ? (1.75 - 0.75 * (u / 0.16)) : 1.0 + 0.03 * Math.sin(u * 14);
      ctx.save();
      ctx.translate(cx, cy - 12);
      ctx.scale(slamScale, slamScale);

      render.fillRR(ctx, -260, -76, 520, 152, 24, 'rgba(15, 23, 42, 0.92)', wc.accent, 2.8);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = wc.accent;
      ctx.shadowBlur = 18;
      ctx.fillStyle = wc.accent;
      ctx.font = '900 38px sans-serif';
      ctx.fillText(wc.title, 0, -24);
      ctx.shadowBlur = 0;

      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 17px sans-serif';
      ctx.fillText(wc.subtitle, 0, 22);

      if (wc.tagsLine) {
        ctx.fillStyle = '#bae6fd';
        ctx.font = '700 12.5px sans-serif';
        ctx.fillText(wc.tagsLine, 0, 50);
      }
      ctx.restore();

      // 首次解锁稀有牌型图鉴金色飘条！
      if (wc.newlyUnlocked && wc.newlyUnlocked.length > 0) {
        const names = wc.newlyUnlocked.map((c) => `${c.icon}${c.name}(+${c.reward}分)`).join('  ');
        render.fillRR(ctx, cx - 230, cy + 84, 460, 34, 12, 'rgba(245, 158, 11, 0.92)', '#fef08a', 1.6);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#0f172a';
        ctx.font = '800 13px sans-serif';
        ctx.fillText(`🏅 新图鉴解锁：${names}`, cx, cy + 101.5);
      }

      ctx.fillStyle = 'rgba(226, 232, 240, 0.75)';
      ctx.font = '600 11.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('点击任意处立即查看本局结算', cx, H - 28);
      ctx.restore();

      buttons = [{
        x: 0,
        y: 0,
        w: W,
        h: H,
        onTap: () => { winCinematic = null; }
      }];
    }

    function drawIncomingInviteBanner() {
      const inv = incomingGameInvite;
      if (!inv) return;
      const bw = 510;
      const bh = 50;
      const bx = (W - bw) / 2;
      const by = 14;
      render.fillRR(ctx, bx, by, bw, bh, 15, 'rgba(15, 23, 42, 0.96)', '#34d399', 2);
      buttons.push({ x: bx, y: by, w: bw, h: bh, onTap: () => {} });

      drawCircularAvatar(bx + 26, by + bh / 2, 16, inv.fromAvatar, inv.fromAvatarUrl);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const ruleName = (mj.RULESETS[inv.ruleset] && mj.RULESETS[inv.ruleset].name) || '麻将';
      ctx.fillStyle = '#fde68a';
      ctx.font = '800 12.5px sans-serif';
      ctx.fillText(`📨 好友 ${inv.fromName} 邀你进桌！`, bx + 50, by + 17);
      ctx.fillStyle = '#bae6fd';
      ctx.font = '600 11px sans-serif';
      ctx.fillText(`${inv.mode === 'quad' ? '四人桌' : '1v1'} · ${ruleName} · 房号 #${inv.roomCode}`, bx + 50, by + 35);

      const accX = bx + bw - 140;
      render.fillRR(ctx, accX, by + 10, 76, 30, 10, '#10b981', '#a7f3d0', 1.2);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#0f172a';
      ctx.font = '800 12px sans-serif';
      ctx.fillText('✅ 进桌', accX + 38, by + 25.5);
      buttons.push({
        x: accX,
        y: by + 10,
        w: 76,
        h: 30,
        onTap: () => {
          audio.join();
          if (cloud && typeof cloud.markInviteHandled === 'function') cloud.markInviteHandled(inv.id);
          incomingGameInvite = null;
          openRoomLobby({
            mode: inv.mode || 'quad',
            code: inv.roomCode,
            docId: inv.roomDocId || '',
            ruleset: inv.ruleset,
            rounds: inv.rounds,
            isHost: false,
            friendProfile: { name: inv.fromName, avatar: inv.fromAvatar },
            toast: `🎉 正在加入好友 ${inv.fromName} 的房间 #${inv.roomCode}...`
          });
        }
      });

      const ignX = bx + bw - 56;
      render.fillRR(ctx, ignX, by + 10, 44, 30, 10, 'rgba(71, 85, 105, 0.9)');
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 11px sans-serif';
      ctx.fillText('忽略', ignX + 22, by + 25.5);
      buttons.push({
        x: ignX,
        y: by + 10,
        w: 44,
        h: 30,
        onTap: () => {
          audio.button();
          if (cloud && typeof cloud.markInviteHandled === 'function') cloud.markInviteHandled(inv.id);
          incomingGameInvite = null;
        }
      });
    }

    function drawMenu(skin) {
      const curTier = ROOM_TIERS.find((t) => t.id === save.roomTier) || ROOM_TIERS[1];

      // 1. 左上角：国风鎏金匾额 + 可点击「+领分」超大字号积分条
      render.drawGlossyBtn(ctx, 18, 12, 158, 38, 12, {
        top: '#854d0e',
        bottom: '#451a03',
        lip: '#290f02',
        stroke: '#fde047',
        lw: 1.5,
        shadow: true
      });
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fef08a';
      ctx.font = '900 17px sans-serif';
      ctx.fillText('🀄 饭饭碰碰屋', 97, 31.5);

      // 积分余额条 + 快捷「+」进入福利领分中心
      render.drawGlassCard(ctx, 182, 12, 138, 38, 12, {
        top: 'rgba(30, 41, 59, 0.92)',
        bottom: 'rgba(15, 23, 42, 0.96)',
        border: save.beans < BAILOUT_THRESHOLD ? '#f43f5e' : 'rgba(253, 224, 71, 0.5)',
        lw: 1.4
      });
      ctx.textAlign = 'left';
      ctx.fillStyle = save.beans < BAILOUT_THRESHOLD ? '#fda4af' : '#fde047';
      ctx.font = '900 14.5px sans-serif';
      ctx.fillText(`🏅 ${save.beans}`, 192, 31.5);

      render.drawGlossyBtn(ctx, 286, 18, 28, 26, 7, {
        top: '#34d399',
        bottom: '#059669',
        lip: '#065f46',
        stroke: '#d1fae5',
        lw: 1,
        shadow: false
      });
      ctx.textAlign = 'center';
      ctx.fillStyle = '#064e3b';
      ctx.font = '900 17px sans-serif';
      ctx.fillText('+', 300, 31);
      buttons.push({
        x: 182,
        y: 12,
        w: 138,
        h: 38,
        onTap: () => { audio.button(); welfareTab = 'signin'; showWelfareModal = true; }
      });

      // 2. 玩家个人鎏金名片（清晰大字号：支持游客免登录试玩 + ✏️随时改昵称 + 一键微信登录）
      const profX = 18;
      const profY = 56;
      const profW = 302;
      const profH = 52;
      render.drawGlassCard(ctx, profX, profY, profW, profH, 13, {
        border: save.profile.wxLoggedIn ? 'rgba(52, 211, 153, 0.58)' : 'rgba(245, 196, 81, 0.36)',
        lw: 1.4
      });
      drawCircularAvatar(profX + 25, profY + profH / 2, 17, save.profile.avatar, save.profile.avatarUrl);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 14.5px sans-serif';
      const dispName = String(save.profile.name || '游客').slice(0, 6);
      ctx.fillText(dispName, profX + 48, profY + 18);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '700 11.5px sans-serif';
      ctx.fillText(`ID:${save.profile.shortId}·${save.profile.wxLoggedIn ? '微信' : '游客'}`, profX + 48, profY + 37);

      const editBtnX = profX + 168;
      const editBtnY = profY + 11;
      render.fillRR(ctx, editBtnX, editBtnY, 54, 30, 8, 'rgba(51, 65, 85, 0.94)', 'rgba(255,255,255,0.24)', 1.1);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 12px sans-serif';
      ctx.fillText('✏️改名', editBtnX + 27, editBtnY + 15.5);
      buttons.push({ x: editBtnX, y: editBtnY, w: 54, h: 30, onTap: promptEditNickname });

      const wxBtnX = profX + 226;
      const wxBtnY = profY + 11;
      const wxBtnW = 70;
      if (save.profile.wxLoggedIn) {
        render.fillRR(ctx, wxBtnX, wxBtnY, wxBtnW, 30, 8, 'rgba(16, 185, 129, 0.24)', '#34d399', 1.1);
        ctx.fillStyle = '#6ee7b7';
        ctx.font = '800 12px sans-serif';
        ctx.fillText('✅微信', wxBtnX + wxBtnW / 2, wxBtnY + 15.5);
      } else {
        render.drawGlossyBtn(ctx, wxBtnX, wxBtnY, wxBtnW, 30, 8, {
          top: '#22c55e',
          bottom: '#059669',
          lip: '#065f46',
          stroke: '#bbf7d0',
          lw: 1.1,
          shadow: false
        });
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 12px sans-serif';
        ctx.fillText('微信登录', wxBtnX + wxBtnW / 2, wxBtnY + 15.5);
        wxLoginRect = { x: wxBtnX, y: wxBtnY, w: wxBtnW, h: 30 };
        buttons.push({ x: wxBtnX, y: wxBtnY, w: wxBtnW, h: 30, onTap: triggerBrowserOrFallbackWxLogin });
      }

      // 3. 右上角精简功能栏（第1行：📖 规则 + ⚙️ 设置；第2行：🎁 免费领分 + 👥 好友；所有音色/声音/音乐收纳进设置弹窗！）
      const rightBtnY = hasCapsule ? capsuleSafeTopY : 12;
      const settingsBtnW = 104;
      const settingsBtnX = W - 18 - settingsBtnW;
      render.drawGlassCard(ctx, settingsBtnX, rightBtnY, settingsBtnW, 36, 11, {
        top: 'rgba(51, 65, 85, 0.92)',
        bottom: 'rgba(30, 41, 59, 0.96)',
        border: 'rgba(203, 213, 225, 0.45)',
        lw: 1.3
      });
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 13.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('⚙️ 设置', settingsBtnX + settingsBtnW / 2, rightBtnY + 18.5);
      buttons.push({
        x: settingsBtnX,
        y: rightBtnY,
        w: settingsBtnW,
        h: 36,
        onTap: () => { audio.button(); showSettingsModal = true; }
      });

      const rulesBtnW = 104;
      const rulesBtnX = settingsBtnX - rulesBtnW - 8;
      render.drawGlossyBtn(ctx, rulesBtnX, rightBtnY, rulesBtnW, 36, 11, {
        top: '#38bdf8',
        bottom: '#0284c7',
        lip: '#075985',
        stroke: '#bae6fd',
        lw: 1.2,
        shadow: false
      });
      ctx.fillStyle = '#0f172a';
      ctx.font = '900 13.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('📖 规则', rulesBtnX + rulesBtnW / 2, rightBtnY + 18.5);
      buttons.push({
        x: rulesBtnX,
        y: rightBtnY,
        w: rulesBtnW,
        h: 36,
        onTap: () => { audio.button(); rulesTab = save.ruleset; rulesPage = 0; showRulesModal = true; }
      });

      const row2Y = rightBtnY + 44;
      const friendsBtnW = 114;
      const friendsBtnX = W - 18 - friendsBtnW;
      render.drawGlassCard(ctx, friendsBtnX, row2Y, friendsBtnW, 36, 11, {
        top: 'rgba(16, 185, 129, 0.34)',
        bottom: 'rgba(6, 78, 59, 0.5)',
        border: '#34d399',
        lw: 1.3
      });
      ctx.fillStyle = '#a7f3d0';
      ctx.font = '800 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`👥 好友(${save.friends.length})`, friendsBtnX + friendsBtnW / 2, row2Y + 18.5);
      if (friendRequests.length > 0) {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(friendsBtnX + friendsBtnW - 6, row2Y + 6, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      buttons.push({
        x: friendsBtnX,
        y: row2Y,
        w: friendsBtnW,
        h: 36,
        onTap: () => openInGameInvitePanel(friendRequests.length > 0 ? 'add' : 'game')
      });

      const wfBadge = getWelfareBadgeCount();
      const wfBtnW = 118;
      const wfBtnX = friendsBtnX - wfBtnW - 8;
      render.drawGlossyBtn(ctx, wfBtnX, row2Y, wfBtnW, 36, 11, {
        top: '#f59e0b',
        bottom: '#d97706',
        lip: '#92400e',
        stroke: '#fef08a',
        lw: 1.3,
        shadow: false
      });
      ctx.fillStyle = '#0f172a';
      ctx.font = '900 13.5px sans-serif';
      ctx.fillText(save.beans < BAILOUT_THRESHOLD ? '🆘 领救济金' : '🎁 免费领分', wfBtnX + wfBtnW / 2, row2Y + 18.5);
      if (wfBadge > 0) {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(wfBtnX + wfBtnW - 6, row2Y + 6, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 10px sans-serif';
        ctx.fillText(String(wfBadge), wfBtnX + wfBtnW - 6, row2Y + 6.5);
      }
      buttons.push({
        x: wfBtnX,
        y: row2Y,
        w: wfBtnW,
        h: 36,
        onTap: () => { audio.button(); welfareTab = 'signin'; showWelfareModal = true; }
      });

      // 4. 中央暖金柔光晕 + 5张招牌写实 3D 麻将展示
      const heroGlow = ctx.createRadialGradient(W / 2, 86, 10, W / 2, 86, 195);
      heroGlow.addColorStop(0, 'rgba(253, 224, 71, 0.22)');
      heroGlow.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = heroGlow;
      ctx.fillRect(W / 2 - 200, 10, 400, 146);

      [0, 9, 18, 25, 32].forEach((tid, idx) => {
        render.drawTile(ctx, tid, W / 2 - 154 + idx * 63, 44, 54, 76, {
          lipColor: skin.tileLip
        });
      });

      render.fillRR(ctx, W / 2 - 158, 127, 316, 28, 14, 'rgba(15, 23, 42, 0.78)', 'rgba(245, 196, 81, 0.48)', 1.2);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fef08a';
      ctx.font = '800 14px sans-serif';
      ctx.fillText('✦ 东北 · 四川正宗地方麻将包厢 ✦', W / 2, 141.5);

      // 5. 4大地方玩法精品卡片（超大护眼清晰字号，长辈一眼看清）
      const ruleCardMeta = {
        shenyang: { accent: '#34d399', badge: '经典国粹', line1: '136张无混 · 可吃碰杠', line2: '开门三色幺九 · 夹胡飘胡' },
        liaoyang: { accent: '#fbbf24', badge: '人气推荐', line1: '翻牌定混与鸡 · 站着提', line2: '胡三家点炮+1 · 亮牌叠番' },
        jiajiawan: { accent: '#fb923c', badge: '爽快番型', line1: '带混可吃开门 · 含字清一色', line2: '输三家点炮+1 · 实时杠分' },
        sichuan: { accent: '#fb7185', badge: '血战到底', line1: '108张无字 · 定缺不可吃', line2: '刮风下雨杠分 · 血战到底' }
      };
      const ruleKeys = ['shenyang', 'liaoyang', 'jiajiawan', 'sichuan'];
      const rCardW = 222;
      const rGap = 10;
      const rStartX = (W - (rCardW * 4 + rGap * 3)) / 2;

      ruleKeys.forEach((rk, i) => {
        const cfg = mj.RULESETS[rk];
        const meta = ruleCardMeta[rk];
        const cx = rStartX + i * (rCardW + rGap);
        const cy = 162;
        const selected = save.ruleset === rk;
        render.drawGlassCard(ctx, cx, cy, rCardW, 110, 15, {
          top: selected ? 'rgba(42, 34, 22, 0.96)' : 'rgba(20, 31, 52, 0.88)',
          bottom: selected ? 'rgba(20, 18, 14, 0.97)' : 'rgba(11, 18, 32, 0.94)',
          border: selected ? '#fde047' : 'rgba(255, 255, 255, 0.18)',
          lw: selected ? 2.5 : 1.3,
          glow: selected ? 'rgba(253, 224, 71, 0.42)' : ''
        });

        render.fillRR(ctx, cx + 14, cy + 2, rCardW - 28, 3.5, 2, selected ? '#fde047' : meta.accent);
        render.fillRR(ctx, cx + rCardW - 68, cy + 11, 58, 20, 7, selected ? '#fde047' : 'rgba(255,255,255,0.12)');
        ctx.textAlign = 'center';
        ctx.fillStyle = selected ? '#0f172a' : meta.accent;
        ctx.font = '800 11px sans-serif';
        ctx.fillText(selected ? '✓ 已选' : meta.badge, cx + rCardW - 39, cy + 21.5);

        ctx.textAlign = 'left';
        ctx.fillStyle = selected ? '#fef08a' : '#ffffff';
        ctx.font = '900 17.5px sans-serif';
        ctx.fillText(cfg.name, cx + 12, cy + 24);

        ctx.fillStyle = meta.accent;
        ctx.font = '700 12px sans-serif';
        ctx.fillText(cfg.tag.slice(0, 15), cx + 12, cy + 49);

        ctx.fillStyle = '#e2e8f0';
        ctx.font = '600 12.5px sans-serif';
        ctx.fillText(meta.line1, cx + 12, cy + 72);
        ctx.fillText(meta.line2, cx + 12, cy + 93);

        buttons.push({
          x: cx,
          y: cy,
          w: rCardW,
          h: 110,
          onTap: () => {
            save.ruleset = rk;
            audio.tileTap();
            persist();
          }
        });
      });

      // 6. 局数 + 场次档位双栏（自由选 1/4/8/12局 与 休闲1倍/欢乐2倍/雀神5倍，台费倍率一目了然！）
      const cfgBarY = 280;
      // 左半栏：对战局数
      render.drawGlassCard(ctx, rStartX, cfgBarY, 378, 42, 12, {
        border: 'rgba(255, 255, 255, 0.16)',
        lw: 1.1
      });
      ctx.fillStyle = '#fde68a';
      ctx.font = '800 13px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('局数', rStartX + 12, cfgBarY + 21.5);

      ROUND_OPTIONS.forEach((rc, idx) => {
        const bx = rStartX + 52 + idx * 80;
        const active = save.matchRounds === rc;
        if (active) {
          render.drawGlossyBtn(ctx, bx, cfgBarY + 5, 74, 32, 9, {
            top: '#38bdf8',
            bottom: '#0284c7',
            lip: '#075985',
            stroke: '#e0f2fe',
            lw: 1.1,
            shadow: false
          });
        } else {
          render.fillRR(ctx, bx, cfgBarY + 5, 74, 32, 9, 'rgba(30, 41, 59, 0.88)', 'rgba(255,255,255,0.16)', 1);
        }
        ctx.fillStyle = active ? '#0f172a' : '#f1f5f9';
        ctx.font = '800 13.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${rc}局`, bx + 37, cfgBarY + 21.5);
        buttons.push({
          x: bx,
          y: cfgBarY + 5,
          w: 74,
          h: 32,
          onTap: () => {
            save.matchRounds = rc;
            audio.tileTap();
            persist();
          }
        });
      });

      // 右半栏：包厢场次（休闲免台 / 欢乐2倍80费 / 雀神5倍200费）
      const tierBarX = rStartX + 388;
      const tierBarW = 530;
      render.drawGlassCard(ctx, tierBarX, cfgBarY, tierBarW, 42, 12, {
        border: 'rgba(253, 224, 71, 0.25)',
        lw: 1.1
      });
      ctx.fillStyle = '#fde68a';
      ctx.font = '800 13px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('场次', tierBarX + 12, cfgBarY + 21.5);

      ROOM_TIERS.forEach((tr, idx) => {
        const bx = tierBarX + 52 + idx * 158;
        const bw = 152;
        const active = save.roomTier === tr.id;
        const locked = save.beans < tr.minBeans;
        if (active) {
          render.drawGlossyBtn(ctx, bx, cfgBarY + 5, bw, 32, 9, tr.id === 'master'
            ? { top: '#fb7185', bottom: '#e11d48', lip: '#881337', stroke: '#fecdd3', lw: 1.2, shadow: false }
            : tr.id === 'happy'
              ? { top: '#fbbf24', bottom: '#d97706', lip: '#92400e', stroke: '#fef08a', lw: 1.2, shadow: false }
              : { top: '#34d399', bottom: '#059669', lip: '#065f46', stroke: '#a7f3d0', lw: 1.2, shadow: false }
          );
        } else {
          render.fillRR(ctx, bx, cfgBarY + 5, bw, 32, 9, 'rgba(30, 41, 59, 0.88)', locked ? 'rgba(148,163,184,0.2)' : 'rgba(255,255,255,0.18)', 1);
        }
        ctx.textAlign = 'center';
        ctx.fillStyle = active ? (tr.id === 'master' ? '#ffffff' : '#0f172a') : locked ? '#94a3b8' : '#f8fafc';
        ctx.font = '800 12.5px sans-serif';
        const tierIcon = Array.from(tr.name)[0] || '';
        const label = tr.fee > 0 ? `${tierIcon}${tr.short}·${tr.fee}费` : `${tierIcon}${tr.short}·免台`;
        ctx.fillText(label, bx + bw / 2, cfgBarY + 21.5);
        buttons.push({
          x: bx,
          y: cfgBarY + 5,
          w: bw,
          h: 32,
          onTap: () => {
            if (save.beans < tr.minBeans) {
              audio.lose();
              platform.showToast(`进入${tr.name}需至少 ${tr.minBeans} 积分（当前 ${save.beans} 分）`);
              return;
            }
            save.roomTier = tr.id;
            audio.tileTap();
            persist();
          }
        });
      });

      // 7. 三大立体高光核心开局按钮（⚡ 快速匹配 / 🏠 四人好友房 / 💞 1v1 好友房）
      const ctaY = 338;
      const ctaH = 66;
      const ctaGap = 12;
      const ctaList = [
        {
          id: 'quick_match',
          label: `⚡ 快速匹配 (${curTier.short})`,
          sub: `真人匹配 · 5秒少人AI自动补位`,
          w: 312,
          darkText: true,
          btn: { top: '#34d399', bottom: '#059669', lip: '#065f46', stroke: '#d1fae5', lw: 1.7 },
          onTap: () => {
            audio.button();
            startQuickMatch();
          }
        },
        {
          id: 'quad',
          label: `🏠 四人好友房 (${save.matchRounds}局)`,
          sub: `微信邀友 · ${curTier.desc}`,
          w: 291,
          darkText: true,
          btn: { top: '#fbbf24', bottom: '#d97706', lip: '#92400e', stroke: '#fef08a', lw: 1.6 },
          onTap: () => {
            audio.button();
            openRoomLobby({ mode: 'quad' });
          }
        },
        {
          id: 'duo',
          label: `💞 1v1 好友房 (${save.matchRounds}局)`,
          sub: `双人快战 · 同屏或微信联机`,
          w: 291,
          darkText: false,
          btn: { top: '#f472b6', bottom: '#db2777', lip: '#9d174d', stroke: '#fbcfe8', lw: 1.6 },
          onTap: () => {
            audio.button();
            openRoomLobby({ mode: 'duo' });
          }
        }
      ];
      let ctaX = rStartX;
      ctaList.forEach((m) => {
        render.drawGlossyBtn(ctx, ctaX, ctaY, m.w, ctaH, 18, m.btn);
        ctx.fillStyle = m.darkText ? '#0b1914' : '#ffffff';
        ctx.font = '900 17px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(m.label, ctaX + m.w / 2, ctaY + 24);
        ctx.fillStyle = m.darkText ? 'rgba(11, 25, 20, 0.85)' : 'rgba(255, 255, 255, 0.92)';
        ctx.font = '700 12.5px sans-serif';
        ctx.fillText(m.sub, ctaX + m.w / 2, ctaY + 48);
        buttons.push({ x: ctaX, y: ctaY, w: m.w, h: ctaH, onTap: m.onTap });
        ctaX += m.w + ctaGap;
      });

      // 8. 底部休闲底栏（音乐与声音已收纳进右上角「⚙️ 设置」，大厅更清爽宽敞！）
      const unlockedCodexCnt = HAND_CODEX.filter((c) => (save.codex[c.id] || 0) > 0).length;
      const curSkinObj = render.TABLE_SKINS.find((s) => s.id === save.skin) || render.TABLE_SKINS[0];
      const wfLeftSpins = Math.max(0, DAILY_WHEEL_LIMIT - ensureDailyWelfare().wheelSpinsUsed);
      const dockBtns = [
        {
          label: `🎨 装扮商城 · ${curSkinObj.name}`,
          w: 278,
          border: '#fbbf24',
          fg: '#fde68a',
          onTap: () => { audio.button(); shopTab = 'shop'; showShopModal = true; }
        },
        {
          label: `🏅 牌型图鉴 (${unlockedCodexCnt}/${HAND_CODEX.length})`,
          w: 230,
          border: '#a78bfa',
          fg: '#ddd6fe',
          onTap: () => { audio.button(); shopTab = 'codex'; showShopModal = true; }
        },
        {
          label: `🎡 幸运转盘 (免${wfLeftSpins}次)`,
          w: 230,
          border: '#34d399',
          fg: '#a7f3d0',
          onTap: () => { audio.button(); welfareTab = 'wheel'; showWelfareModal = true; }
        }
      ];
      const totalDockW = dockBtns.reduce((a, b) => a + b.w, 0) + 28;
      let dbx = W / 2 - totalDockW / 2;
      dockBtns.forEach((b) => {
        render.drawGlassCard(ctx, dbx, 422, b.w, 44, 13, { border: b.border, lw: 1.4 });
        ctx.fillStyle = b.fg;
        ctx.font = '800 14.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(b.label, dbx + b.w / 2, 444.5);
        buttons.push({ x: dbx, y: 422, w: b.w, h: 44, onTap: b.onTap });
        dbx += b.w + 14;
      });

      // 微信小游戏合规底部栏：《健康游戏忠告》+ 《饭饭碰碰屋》纯休闲积分声明
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
      ctx.font = '600 11.5px sans-serif';
      ctx.fillText(
        '健康游戏忠告：抵制不良游戏，拒绝盗版游戏。适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。｜《饭饭碰碰屋》纯积分休闲娱乐',
        W / 2,
        504
      );
    }

    /**
     * ⚡ 快速匹配界面（动态搜索动画 + 5秒倒计时 + 实时展示已匹配真人与自动补位 AI）
     */
    function drawMatchmakingScreen() {
      if (!matchmaking) {
        screen = 'menu';
        return;
      }
      const cfg = mj.RULESETS[matchmaking.ruleset] || mj.RULESETS.shenyang;
      const mw = 740;
      const mh = 420;
      const mx = (W - mw) / 2;
      const my = (H - mh) / 2;
      render.drawPanelFrame(ctx, mx, my, mw, mh, 24, { accent: '#34d399', headerH: 64 });

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fef08a';
      ctx.font = '900 22px sans-serif';
      ctx.fillText(`⚡ 快速匹配 · ${cfg.name} (${matchmaking.tierName})`, W / 2, my + 32);

      // 动态倒计时进度条与雷达圆环
      const remain = Math.max(0, matchmaking.maxWait - matchmaking.elapsed);
      const ratio = Math.min(1, matchmaking.elapsed / Math.max(0.1, matchmaking.maxWait));
      const pulse = 0.5 + 0.5 * Math.sin(matchmaking.elapsed * 5.2);

      ctx.save();
      ctx.strokeStyle = matchmaking.phase === 'launching' ? '#4ade80' : `rgba(52, 211, 153, ${0.4 + 0.45 * pulse})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(W / 2, my + 124, 34 + pulse * 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      render.fillRR(ctx, W / 2 - 40, my + 90, 80, 68, 22, 'rgba(15, 23, 42, 0.92)', '#34d399', 2);
      ctx.fillStyle = matchmaking.phase === 'launching' ? '#4ade80' : '#fef08a';
      ctx.font = '900 24px sans-serif';
      ctx.fillText(matchmaking.phase === 'launching' ? '✅' : `${Math.ceil(remain)}s`, W / 2, my + 125);

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '800 15px sans-serif';
      ctx.fillText(matchmaking.statusText, W / 2, my + 184);

      // 5秒进度条
      const barW = 460;
      const barX = W / 2 - barW / 2;
      const barY = my + 206;
      render.fillRR(ctx, barX, barY, barW, 12, 6, 'rgba(15, 23, 42, 0.85)', 'rgba(255,255,255,0.16)', 1);
      render.fillRR(ctx, barX, barY, Math.max(14, Math.round(barW * ratio)), 12, 6, matchmaking.phase === 'launching' ? '#4ade80' : '#34d399');

      // 4 位牌桌席位卡
      const cardW = 156;
      const cardH = 112;
      const cardGap = 14;
      const startX = W / 2 - (cardW * 4 + cardGap * 3) / 2;
      const cardY = my + 234;
      const seats = matchmaking.seats || [null, null, null, null];

      seats.forEach((s, i) => {
        const cx = startX + i * (cardW + cardGap);
        if (s) {
          const isAi = Boolean(s.isAI);
          render.drawGlassCard(ctx, cx, cardY, cardW, cardH, 14, {
            border: isAi ? '#fbbf24' : '#34d399',
            lw: 1.8
          });
          drawCircularAvatar(cx + cardW / 2, cardY + 34, 20, s.avatar || '🐼', s.avatarUrl || '');
          ctx.textAlign = 'center';
          ctx.fillStyle = '#ffffff';
          ctx.font = '800 14px sans-serif';
          ctx.fillText(String(s.name || `玩家${i + 1}`).slice(0, 7), cx + cardW / 2, cardY + 72);
          ctx.fillStyle = isAi ? '#fde047' : '#6ee7b7';
          ctx.font = '800 12px sans-serif';
          ctx.fillText(i === matchmaking.mySeatIdx ? '⭐ 你已就位' : isAi ? '🤖 AI 补位就绪' : '🟢 真人牌友', cx + cardW / 2, cardY + 95);
        } else {
          render.drawGlassCard(ctx, cx, cardY, cardW, cardH, 14, {
            border: 'rgba(148, 163, 184, 0.32)',
            lw: 1.2
          });
          const dots = '.'.repeat(1 + (Math.floor(matchmaking.elapsed * 3) % 3));
          ctx.textAlign = 'center';
          ctx.font = '28px sans-serif';
          ctx.fillText('🔍', cx + cardW / 2, cardY + 38);
          ctx.fillStyle = '#cbd5e1';
          ctx.font = '800 13.5px sans-serif';
          ctx.fillText(`匹配中${dots}`, cx + cardW / 2, cardY + 76);
          ctx.fillStyle = '#94a3b8';
          ctx.font = '700 11.5px sans-serif';
          ctx.fillText('超5秒AI补位', cx + cardW / 2, cardY + 96);
        }
      });

      // 底部按钮：取消匹配
      if (matchmaking.phase === 'searching') {
        render.drawGlossyBtn(ctx, W / 2 - 96, my + mh - 56, 192, 42, 13, {
          top: '#64748b',
          bottom: '#475569',
          lip: '#1e293b',
          stroke: '#cbd5e1',
          lw: 1.2,
          shadow: false
        });
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 15px sans-serif';
        ctx.fillText('✕ 取消匹配', W / 2, my + mh - 34.5);
        buttons.push({ x: W / 2 - 96, y: my + mh - 56, w: 192, h: 42, onTap: cancelQuickMatch });
      }
    }

    function drawDuoLobby() {
      if (!inviteRoom) openRoomLobby({ mode: 'duo' });
      const cfg = mj.RULESETS[save.ruleset];
      const isQuad = inviteRoom.mode === 'quad';
      const seatCount = isQuad ? 4 : 2;
      const joinedCount = inviteRoom.seats.filter(Boolean).length;

      // 左上角：返回大厅 + 音效开关 + 云联机状态徽章（始终避开微信右上角胶囊）
      render.fillRR(ctx, 18, 16, 92, 34, 12, 'rgba(15, 23, 42, 0.84)', 'rgba(255,255,255,0.28)', 1.2);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('← 返回大厅', 64, 33.5);
      buttons.push({
        x: 18,
        y: 16,
        w: 92,
        h: 34,
        onTap: () => {
          audio.button();
          if (cloud) cloud.closeWatcher();
          screen = 'menu';
        }
      });

      render.fillRR(ctx, 118, 16, 38, 34, 12, save.muted ? 'rgba(71, 85, 105, 0.85)' : 'rgba(16, 185, 129, 0.85)', 'rgba(255,255,255,0.28)', 1.2);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 14px sans-serif';
      ctx.fillText(save.muted ? '🔇' : '🔊', 137, 33.5);
      buttons.push({ x: 118, y: 16, w: 38, h: 34, onTap: toggleSound });

      // 紧凑背景音乐切换按钮
      const bgmInfo = typeof audio.getBgmTrackInfo === 'function' ? audio.getBgmTrackInfo() : { id: save.bgm, name: '🎵' };
      const bgmActive = bgmInfo.id !== 'off' && !save.muted;
      render.fillRR(ctx, 162, 16, 98, 34, 12, bgmActive ? 'rgba(14, 165, 233, 0.35)' : 'rgba(71, 85, 105, 0.72)', bgmActive ? '#38bdf8' : 'rgba(255,255,255,0.24)', 1.2);
      ctx.fillStyle = bgmActive ? '#bae6fd' : '#cbd5e1';
      ctx.font = '700 11px sans-serif';
      ctx.fillText(bgmInfo.id === 'off' ? '🎵 关音乐' : bgmInfo.name, 211, 33.5);
      buttons.push({ x: 162, y: 16, w: 98, h: 34, onTap: cycleBgmTrack });

      // 云联机状态指示条（未连接时点击可一键重试连接）
      render.fillRR(ctx, 268, 18, 168, 30, 11, 'rgba(15, 23, 42, 0.78)', inviteRoom.cloudReady ? '#34d399' : '#f59e0b', 1.1);
      ctx.fillStyle = inviteRoom.cloudReady ? '#6ee7b7' : '#fde68a';
      ctx.font = '700 11.5px sans-serif';
      ctx.fillText(inviteRoom.cloudStatus || '⚪ 本地模式', 352, 33.5);
      if (!inviteRoom.cloudReady) {
        buttons.push({
          x: 268,
          y: 18,
          w: 168,
          h: 30,
          onTap: () => {
            audio.button();
            openRoomLobby({
              mode: inviteRoom.mode,
              code: inviteRoom.code,
              docId: inviteRoom.docId,
              isHost: inviteRoom.isHost,
              toast: '🔄 正在重新连接微信云房间...'
            });
          }
        });
      }

      // 房间主面板
      const pw = 780;
      const ph = 424;
      const px = (W - pw) / 2;
      const py = 68;
      render.fillRR(ctx, px, py, pw, ph, 22, 'rgba(15, 23, 42, 0.88)', isQuad ? 'rgba(251, 191, 36, 0.65)' : 'rgba(244, 114, 182, 0.65)', 1.8);

      // 标题 & 房间号条
      ctx.textAlign = 'left';
      ctx.fillStyle = isQuad ? '#fde68a' : '#fbcfe8';
      ctx.font = '800 19px sans-serif';
      ctx.fillText(`${isQuad ? '🏠 四人好友房' : '💞 1v1 好友房'} · 房号 #${inviteRoom.code} (${joinedCount}/${seatCount}人)`, px + 24, py + 34);

      // 复制房号 & 输入房号按钮
      const copyX = px + pw - 214;
      render.fillRR(ctx, copyX, py + 18, 92, 30, 10, 'rgba(51, 65, 85, 0.9)', 'rgba(255,255,255,0.25)', 1);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 11.5px sans-serif';
      ctx.fillText('📋 复制房号', copyX + 46, py + 33.5);
      buttons.push({
        x: copyX,
        y: py + 18,
        w: 92,
        h: 30,
        onTap: () => {
          audio.button();
          platform.copyText(inviteRoom.code, () => {
            setRoomToast(`📋 已复制房间号 ${inviteRoom.code}，快发给好友吧！`);
          });
        }
      });

      const joinCodeX = px + pw - 114;
      render.fillRR(ctx, joinCodeX, py + 18, 92, 30, 10, '#38bdf8', '#bae6fd', 1);
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 11.5px sans-serif';
      ctx.fillText('🔑 输房号进房', joinCodeX + 46, py + 33.5);
      buttons.push({
        x: joinCodeX,
        y: py + 18,
        w: 92,
        h: 30,
        onTap: () => {
          audio.button();
          platform.promptText('输入好友的 6 位房间号', '例如 842916', (val) => {
            const cleaned = val.replace(/[^0-9A-Za-z]/g, '').slice(0, 8);
            if (!cleaned) return;
            audio.join();
            openRoomLobby({
              mode: inviteRoom.mode,
              code: cleaned,
              isHost: false,
              toast: `🔍 正在加入房间 #${cleaned}...`
            });
          });
        }
      });

      // 玩法 + 局数快速切换栏（房主可切换并实时同步到云端）
      ctx.textAlign = 'left';
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '600 12px sans-serif';
      ctx.fillText('玩法：', px + 24, py + 76);

      ['shenyang', 'liaoyang', 'jiajiawan', 'sichuan'].forEach((rk, idx) => {
        const rx = px + 66 + idx * 94;
        const active = save.ruleset === rk;
        render.fillRR(ctx, rx, py + 61, 88, 30, 10, active ? '#fde047' : 'rgba(30, 41, 59, 0.9)', active ? '#ffffff' : 'rgba(255,255,255,0.2)', 1.2);
        ctx.textAlign = 'center';
        ctx.fillStyle = active ? '#0f172a' : '#e2e8f0';
        ctx.font = '700 11px sans-serif';
        ctx.fillText(mj.RULESETS[rk].name, rx + 44, py + 76.5);
        if (inviteRoom.isHost) {
          buttons.push({
            x: rx,
            y: py + 61,
            w: 88,
            h: 30,
            onTap: () => {
              save.ruleset = rk;
              audio.tileTap();
              persist();
              if (cloud && inviteRoom.cloudReady) {
                cloud.updateRoomConfig(inviteRoom.code, { ruleset: save.ruleset, rounds: save.matchRounds });
              }
            }
          });
        }
      });

      ctx.textAlign = 'left';
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '600 12px sans-serif';
      ctx.fillText('局数：', px + 462, py + 76);

      ROUND_OPTIONS.forEach((rc, idx) => {
        const bx = px + 504 + idx * 62;
        const active = save.matchRounds === rc;
        render.fillRR(ctx, bx, py + 61, 56, 30, 10, active ? '#38bdf8' : 'rgba(30, 41, 59, 0.9)', active ? '#ffffff' : 'rgba(255,255,255,0.2)', 1.2);
        ctx.textAlign = 'center';
        ctx.fillStyle = active ? '#0f172a' : '#e2e8f0';
        ctx.font = '700 11px sans-serif';
        ctx.fillText(`${rc}局`, bx + 28, py + 76.5);
        if (inviteRoom.isHost) {
          buttons.push({
            x: bx,
            y: py + 61,
            w: 56,
            h: 30,
            onTap: () => {
              save.matchRounds = rc;
              audio.tileTap();
              persist();
              if (cloud && inviteRoom.cloudReady) {
                cloud.updateRoomConfig(inviteRoom.code, { ruleset: save.ruleset, rounds: save.matchRounds });
              }
            }
          });
        }
      });

      // 2人 / 4人席位卡片
      const cardY = py + 112;
      const cardH = 166;
      if (isQuad) {
        const cardW = 168;
        const gap = 16;
        const startX = W / 2 - (cardW * 4 + gap * 3) / 2;
        const seatLabels = ['1号 · 房主', '2号 · 下家', '3号 · 对家', '4号 · 上家'];
        for (let i = 0; i < 4; i++) {
          const cx = startX + i * (cardW + gap);
          const s = inviteRoom.seats[i];
          const isMe = i === inviteRoom.mySeatIdx;
          if (s) {
            render.fillRR(ctx, cx, cardY, cardW, cardH, 16, 'rgba(30, 41, 59, 0.94)', isMe ? '#fde047' : '#34d399', 1.8);
            ctx.textAlign = 'center';
            ctx.font = '38px sans-serif';
            ctx.fillText(s.avatar || '🐼', cx + cardW / 2, cardY + 48);
            ctx.fillStyle = '#ffffff';
            ctx.font = '800 14.5px sans-serif';
            ctx.fillText(isMe ? `${s.name} (我)` : s.name, cx + cardW / 2, cardY + 90);
            ctx.fillStyle = '#94a3b8';
            ctx.font = '600 11px sans-serif';
            ctx.fillText(seatLabels[i], cx + cardW / 2, cardY + 112);
            render.fillRR(ctx, cx + 32, cardY + 128, cardW - 64, 24, 10, 'rgba(16, 185, 129, 0.25)', '#34d399', 1);
            ctx.fillStyle = '#6ee7b7';
            ctx.font = '700 11px sans-serif';
            ctx.fillText('✅ 已入座', cx + cardW / 2, cardY + 140.5);
          } else {
            render.fillRR(ctx, cx, cardY, cardW, cardH, 16, 'rgba(30, 41, 59, 0.5)', 'rgba(251, 191, 36, 0.55)', 1.4);
            ctx.textAlign = 'center';
            ctx.font = '34px sans-serif';
            ctx.fillText('💌', cx + cardW / 2, cardY + 48);
            ctx.fillStyle = '#fde68a';
            ctx.font = '700 13.5px sans-serif';
            ctx.fillText('邀请好友入座', cx + cardW / 2, cardY + 92);
            ctx.fillStyle = '#94a3b8';
            ctx.font = '500 10.5px sans-serif';
            ctx.fillText(seatLabels[i], cx + cardW / 2, cardY + 114);
            ctx.fillText('空位开局自动补AI', cx + cardW / 2, cardY + 138);
            buttons.push({ x: cx, y: cardY, w: cardW, h: cardH, onTap: triggerWeChatInvite });
          }
        }
      } else {
        const cardW = 286;
        const leftCardX = px + 56;
        const rightCardX = px + pw - 56 - cardW;
        [0, 1].forEach((i) => {
          const cx = i === 0 ? leftCardX : rightCardX;
          const s = inviteRoom.seats[i];
          const isMe = i === inviteRoom.mySeatIdx;
          if (s) {
            render.fillRR(ctx, cx, cardY, cardW, cardH, 18, 'rgba(30, 41, 59, 0.92)', isMe ? '#fde047' : '#34d399', 1.8);
            ctx.textAlign = 'center';
            ctx.font = '42px sans-serif';
            ctx.fillText(s.avatar || '🦊', cx + cardW / 2, cardY + 52);
            ctx.fillStyle = '#ffffff';
            ctx.font = '800 17px sans-serif';
            ctx.fillText(isMe ? `${s.name}（我）` : s.name, cx + cardW / 2, cardY + 98);
            render.fillRR(ctx, cx + 86, cardY + 120, 114, 28, 12, 'rgba(16, 185, 129, 0.25)', '#34d399', 1.2);
            ctx.fillStyle = '#6ee7b7';
            ctx.font = '700 12px sans-serif';
            ctx.fillText(i === 0 ? '✅ 房主就绪' : '✅ 好友已入座', cx + cardW / 2, cardY + 134.5);
          } else {
            render.fillRR(ctx, cx, cardY, cardW, cardH, 18, 'rgba(30, 41, 59, 0.56)', '#f472b6', 1.6);
            ctx.textAlign = 'center';
            ctx.font = '38px sans-serif';
            ctx.fillText(inviteRoom.inviteSent ? '⏳' : '💌', cx + cardW / 2, cardY + 50);
            ctx.fillStyle = '#fbcfe8';
            ctx.font = '800 16px sans-serif';
            ctx.fillText(inviteRoom.inviteSent ? '邀请已发出 · 等待好友入座' : '空位 · 等待邀请好友', cx + cardW / 2, cardY + 96);
            ctx.fillStyle = '#94a3b8';
            ctx.font = '500 12px sans-serif';
            ctx.fillText('点击此处或下方绿色按钮转发给微信好友', cx + cardW / 2, cardY + 128);
            buttons.push({ x: cx, y: cardY, w: cardW, h: cardH, onTap: triggerWeChatInvite });
          }
        });
        render.fillRR(ctx, W / 2 - 28, cardY + 58, 56, 48, 16, '#ec4899', '#fbcfe8', 1.6);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 18px sans-serif';
        ctx.fillText('VS', W / 2, cardY + 83);
      }

      // 提示气泡（若云联机失败，常驻显示精确报错原因，不再消失）
      const hasErr = Boolean(!inviteRoom.cloudReady && inviteRoom.lastError);
      const tipText = hasErr
        ? `⚠️ ${inviteRoom.lastError}`
        : inviteRoom.toastTimer > 0 && inviteRoom.toast
          ? inviteRoom.toast
          : isQuad
            ? `💡 ${cfg.name} 四人云联机房 · 邀请 1~3 位微信好友进房，不足 4 人开局自动补 AI！`
            : `💡 ${cfg.name} 1v1 云联机房 · 转发微信邀请卡给好友，点开即可跨手机实时对打！`;
      render.fillRR(ctx, px + 32, py + 292, pw - 64, 36, 12, 'rgba(15, 23, 42, 0.84)', hasErr ? '#fb7185' : inviteRoom.toastTimer > 0 ? '#fde047' : 'rgba(255,255,255,0.16)', 1.2);
      ctx.textAlign = 'center';
      ctx.fillStyle = hasErr ? '#fecdd3' : inviteRoom.toastTimer > 0 ? '#fde68a' : '#cbd5e1';
      ctx.font = '600 11.5px sans-serif';
      ctx.fillText(tipText.slice(0, 62), W / 2, py + 310.5);

      // 底部操作按钮
      const btnY = py + 344;
      const lobbyBtns = [
        {
          label: '📤 邀请微信好友',
          bg: '#07c160',
          stroke: '#bbf7d0',
          fg: '#ffffff',
          w: 196,
          onTap: triggerWeChatInvite
        }
      ];

      if (!isQuad && inviteRoom.isHost) {
        lobbyBtns.push({
          label: `🤝 同屏 1v1 (${save.matchRounds}局)`,
          bg: '#ec4899',
          stroke: '#fbcfe8',
          fg: '#ffffff',
          w: 198,
          onTap: () => startMatch('duo', { hotseat: true, roomCode: inviteRoom.code, totalRounds: save.matchRounds })
        });
      }

      if (inviteRoom.isHost) {
        const hasCloudFriends = inviteRoom.cloudReady && joinedCount >= 2;
        lobbyBtns.push({
          label: hasCloudFriends
            ? `▶ 开始云联机 (${joinedCount}真人${isQuad && joinedCount < 4 ? '+AI' : ''})`
            : (isQuad ? `▶ 开始四人局 (AI补位)` : `🤖 AI 陪练 (${save.matchRounds}局)`),
          bg: hasCloudFriends ? '#f59e0b' : 'rgba(51, 65, 85, 0.92)',
          stroke: hasCloudFriends ? '#fef08a' : '#94a3b8',
          fg: hasCloudFriends ? '#0f172a' : '#f8fafc',
          w: hasCloudFriends ? 236 : 210,
          onTap: () => startMatch(inviteRoom.mode, {
            cloudOnline: hasCloudFriends,
            cloudSeats: hasCloudFriends ? inviteRoom.seats : null,
            roomCode: inviteRoom.code,
            totalRounds: save.matchRounds
          })
        });
      } else {
        lobbyBtns.push({
          label: '⏳ 等待房主开始对局...',
          bg: 'rgba(51, 65, 85, 0.85)',
          stroke: '#94a3b8',
          fg: '#e2e8f0',
          w: 224,
          onTap: () => { audio.button(); }
        });
      }

      const totalBW = lobbyBtns.reduce((a, b) => a + b.w, 0) + (lobbyBtns.length - 1) * 14;
      let bx = W / 2 - totalBW / 2;
      lobbyBtns.forEach((b) => {
        render.fillRR(ctx, bx, btnY, b.w, 50, 18, b.bg, b.stroke, 1.6);
        ctx.fillStyle = b.fg;
        ctx.font = '800 14px sans-serif';
        ctx.fillText(b.label, bx + b.w / 2, btnY + 25.5);
        buttons.push({ x: bx, y: btnY, w: b.w, h: 50, onTap: b.onTap });
        bx += b.w + 14;
      });
    }

    function drawHandoffOverlay() {
      const nextSeat = round.seats[round.handoffTarget];
      if (!nextSeat) return;
      ctx.fillStyle = 'rgba(7, 12, 24, 0.94)';
      ctx.fillRect(0, 0, W, H);

      const mw = 460;
      const mh = 220;
      const mx = (W - mw) / 2;
      const my = (H - mh) / 2;
      render.fillRR(ctx, mx, my, mw, mh, 22, 'rgba(30, 41, 59, 0.96)', '#ec4899', 2);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '40px sans-serif';
      ctx.fillText(nextSeat.avatar, W / 2, my + 48);

      ctx.fillStyle = '#fbcfe8';
      ctx.font = '800 20px sans-serif';
      ctx.fillText(`🔒 防偷看换人 · 轮到 ${nextSeat.name}`, W / 2, my + 98);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '500 13px sans-serif';
      ctx.fillText('请将屏幕交给对方后，点击下方按钮看牌操作', W / 2, my + 128);

      render.fillRR(ctx, W / 2 - 115, my + 154, 230, 44, 16, '#ec4899', '#fbcfe8', 1.6);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 15px sans-serif';
      ctx.fillText(`👀 我是 ${nextSeat.name}，点击看牌`, W / 2, my + 176.5);

      buttons = [{
        x: 0,
        y: 0,
        w: W,
        h: H,
        onTap: () => {
          audio.button();
          round.viewSeat = round.handoffTarget;
          round.handoffTarget = -1;
        }
      }];
    }

    function drawGameTable(skin) {
      const viewIdx = round.cloudOnline ? round.mySeatIdx : (round.hotseat ? round.viewSeat : 0);
      const me = round.seats[viewIdx];
      const cfg = mj.RULESETS[round.ruleset];
      const curR = match ? match.currentRound : 1;
      const totR = match ? match.totalRounds : 1;
      const shortName = round.ruleset === 'jiajiawan' ? '贾家湾' : cfg.name.slice(0, 2);

      // 左上角精简大字顶栏：返回图标 + 局数/场次/余牌条（清晰易读，不遮挡牌桌）
      render.fillRR(ctx, 10, 8, 38, 34, 10, 'rgba(15, 23, 42, 0.88)', 'rgba(255,255,255,0.3)', 1.2);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fde68a';
      ctx.font = '700 16px sans-serif';
      ctx.fillText('🏠', 29, 25.5);
      buttons.push({
        x: 10,
        y: 8,
        w: 38,
        h: 34,
        onTap: () => {
          audio.button();
          closeTableDrawers();
          if (cloud) cloud.closeWatcher();
          screen = 'menu';
        }
      });

      const stakeTag = (round.stakeMult || 1) > 1 ? `·${round.stakeMult}倍` : '';
      render.fillRR(ctx, 52, 8, 152, 34, 10, 'rgba(15, 23, 42, 0.86)', 'rgba(255,255,255,0.22)', 1.1);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fde047';
      ctx.font = '800 12.5px sans-serif';
      ctx.fillText(`第${curR}/${totR}局·${shortName}${stakeTag}`, 128, 18);
      ctx.fillStyle = '#f1f5f9';
      ctx.font = '700 11.5px sans-serif';
      ctx.fillText(
        round.ruleset === 'liaoyang' ? `余${round.wall.length}张 (${round.wallLimit}黄)` : `余${round.wall.length}张`,
        128,
        33
      );

      // 左上角「门槛 & 鸡牌」可折叠胶囊按钮（大字号清晰展示）
      const ruleStatus = mj.getRuleStatus(me.hand, me.melds, round.ruleset, { discardedHun: me.discardedHun, wildId: round.wildId });
      const hasJiInfo = round.ruleset === 'liaoyang' && round.jiQiangTiles && round.jiQiangTiles.length > 0;
      if (ruleStatus.length > 0 || hasJiInfo) {
        const okCnt = ruleStatus.filter((s) => s.ok).length;
        const allOk = ruleStatus.length > 0 && okCnt === ruleStatus.length;
        let summaryText = '';
        if (ruleStatus.length > 0 && hasJiInfo) {
          summaryText = `门槛${okCnt}/${ruleStatus.length} · 鸡:${round.jiQiangTiles.map((t) => mj.getTileName(t)).join('/')} ${uiRulesOpen ? '▴' : '▾'}`;
        } else if (ruleStatus.length > 0) {
          summaryText = `胡牌门槛 ${okCnt}/${ruleStatus.length}${allOk ? ' ✓' : ''} ${uiRulesOpen ? '▴' : '▾'}`;
        } else {
          summaryText = `鸡:${round.jiQiangTiles.map((t) => mj.getTileName(t)).join('/')} ${uiRulesOpen ? '▴' : '▾'}`;
        }
        render.fillRR(
          ctx,
          10,
          46,
          194,
          28,
          9,
          uiRulesOpen ? 'rgba(56, 189, 248, 0.3)' : allOk ? 'rgba(16, 185, 129, 0.3)' : 'rgba(15, 23, 42, 0.84)',
          uiRulesOpen ? '#38bdf8' : allOk ? '#34d399' : 'rgba(148, 163, 184, 0.42)',
          1.2
        );
        ctx.textAlign = 'center';
        ctx.fillStyle = allOk ? '#a7f3d0' : '#ffffff';
        ctx.font = '800 12px sans-serif';
        ctx.fillText(summaryText, 107, 60.5);
        buttons.push({
          x: 10,
          y: 46,
          w: 194,
          h: 28,
          onTap: () => {
            audio.button();
            const next = !uiRulesOpen;
            closeTableDrawers();
            uiRulesOpen = next;
          }
        });
      }

      // 独立醒目赖子（混牌）大牌展示框：超大无角标遮挡，一眼看清
      if (round.wildId >= 0) {
        const wxBox = 208;
        const wyBox = 6;
        const wwBox = 116;
        const whBox = 68;
        render.fillRR(ctx, wxBox, wyBox, wwBox, whBox, 13, 'rgba(15, 23, 42, 0.94)', '#f59e0b', 1.8);
        render.fillRR(ctx, wxBox + 6, wyBox + 8, 52, 22, 7, '#f59e0b');
        ctx.textAlign = 'center';
        ctx.fillStyle = '#0f172a';
        ctx.font = '900 12px sans-serif';
        ctx.fillText('赖子·混', wxBox + 32, wyBox + 19.5);

        ctx.fillStyle = '#fef08a';
        ctx.font = '900 15.5px sans-serif';
        ctx.fillText(mj.getTileName(round.wildId), wxBox + 32, wyBox + 50);

        render.drawTile(ctx, round.wildId, wxBox + 64, wyBox + 4, 44, 60, {
          isWild: true,
          showWildBadge: false,
          lipColor: skin.tileLip
        });
      }

      // 右上角折叠工具栏 + 局内好友邀约按钮（大字号清晰易点！）
      const topBtnY = capsuleSafeTopY;
      const menuBtnW = 88;
      const menuBtnX = W - 12 - menuBtnW;
      render.fillRR(
        ctx,
        menuBtnX,
        topBtnY,
        menuBtnW,
        34,
        10,
        uiToolsOpen ? 'rgba(56, 189, 248, 0.92)' : 'rgba(15, 23, 42, 0.88)',
        uiToolsOpen ? '#bae6fd' : 'rgba(255,255,255,0.28)',
        1.2
      );
      ctx.fillStyle = uiToolsOpen ? '#0f172a' : '#ffffff';
      ctx.font = '800 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(uiToolsOpen ? '⚙️ 收起 ▴' : '⚙️ 菜单 ▾', menuBtnX + menuBtnW / 2, topBtnY + 17.5);
      buttons.push({
        x: menuBtnX,
        y: topBtnY,
        w: menuBtnW,
        h: 34,
        onTap: () => {
          audio.button();
          const next = !uiToolsOpen;
          closeTableDrawers();
          uiToolsOpen = next;
        }
      });

      // 局内一键好友 / 邀请微信好友按钮
      const inviteBtnW = 68;
      const inviteBtnX = menuBtnX - inviteBtnW - 6;
      render.fillRR(ctx, inviteBtnX, topBtnY, inviteBtnW, 34, 10, 'rgba(16, 185, 129, 0.32)', '#34d399', 1.2);
      ctx.fillStyle = '#a7f3d0';
      ctx.font = '800 12.5px sans-serif';
      ctx.fillText('👥好友', inviteBtnX + inviteBtnW / 2, topBtnY + 17.5);
      if (friendRequests.length > 0) {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(inviteBtnX + inviteBtnW - 5, topBtnY + 5, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      buttons.push({
        x: inviteBtnX,
        y: topBtnY,
        w: inviteBtnW,
        h: 34,
        onTap: () => openInGameInvitePanel(friendRequests.length > 0 ? 'add' : 'game')
      });

      // 托管开启时显示醒目的一键取消胶囊
      if (round.autoPlay && !isCloudGuest()) {
        const autoW = 78;
        const autoX = inviteBtnX - autoW - 6;
        render.fillRR(ctx, autoX, topBtnY, autoW, 34, 10, '#10b981', '#a7f3d0', 1.2);
        ctx.fillStyle = '#0f172a';
        ctx.font = '800 12.5px sans-serif';
        ctx.fillText('🤖托管中', autoX + autoW / 2, topBtnY + 17.5);
        buttons.push({
          x: autoX,
          y: topBtnY,
          w: autoW,
          h: 34,
          onTap: () => {
            round.autoPlay = false;
            round.timedOutAuto = false;
            resetTurnTimer(round.phase === 'claim_prompt' ? CLAIM_TIMEOUT_SEC : TURN_TIMEOUT_SEC);
            audio.button();
          }
        });
      }

      // 副露渲染辅助：吃/碰/明杠对方全部可见；暗杠自己显示3背1明，对方显示4张暗背标「暗」
      function drawMeldGroup(melds, startX, startY, tw, th, opts = {}) {
        if (!Array.isArray(melds) || melds.length === 0) return startX;
        const {
          isOwn = false,
          vertical = false,
          alignRight = false,
          lipColor = skin.tileLip,
          backColor = skin.tileBack
        } = opts;
        let cx = startX;
        let cy = startY;
        const gap = vertical ? 3 : 6;
        melds.forEach((m) => {
          const tiles = (m.tiles && m.tiles.length > 0) ? m.tiles : new Array(m.count || 3).fill(m.tile);
          const groupW = tiles.length * (tw + 1) - 1;
          let tx = alignRight ? cx - groupW : cx;
          tiles.forEach((tid, k) => {
            const hideFace = Boolean(m.concealed) && (m.type === 'wind_kong' ? !isOwn : (!isOwn || k !== 2));
            if (hideFace) {
              render.drawTileBack(ctx, tx, cy, tw, th, backColor, '暗');
            } else {
              render.drawTile(ctx, tid, tx, cy, tw, th, {
                small: true,
                jiQiangBadge: getJiQiangBadge(tid),
                lipColor
              });
            }
            tx += tw + 1;
          });
          if (vertical) {
            cy += th + gap;
          } else {
            cx += groupW + gap;
          }
        });
        return cx;
      }

      // 渲染各自牌前的出牌区（欢乐麻将风格：大尺寸牌河，一目了然）
      function drawSeatDiscardZone(seatIdx, originX, originY, cols, rows, tw, th, cellW, cellH, alignRight = false) {
        const seat = round.seats[seatIdx];
        if (!seat) return;
        const maxShow = cols * rows;
        const zoneW = cols * cellW;
        const zoneH = rows * cellH;
        render.fillRR(ctx, originX - 4, originY - 3, zoneW + 8, zoneH + 6, 10, 'rgba(0, 0, 0, 0.16)', 'rgba(255,255,255,0.08)', 1);
        const list = seat.discards.slice(-maxShow);
        const offsetInSeat = Math.max(0, seat.discards.length - maxShow);
        list.forEach((tid, idx) => {
          const r = Math.floor(idx / cols);
          const cRaw = idx % cols;
          const c = alignRight ? (cols - 1 - cRaw) : cRaw;
          const dx = originX + c * cellW;
          const dy = originY + r * cellH;
          const isLatest = Boolean(round.lastDiscard && round.lastDiscard.fromSeat === seatIdx && (offsetInSeat + idx) === seat.discards.length - 1);
          render.drawTile(ctx, tid, dx, dy, tw, th, {
            isWild: round.wildId >= 0 && tid === round.wildId,
            jiQiangBadge: getJiQiangBadge(tid),
            highlight: isLatest,
            small: true,
            lipColor: skin.tileLip,
            wildBadge: '混'
          });
          if (isLatest) {
            ctx.save();
            ctx.fillStyle = '#fde047';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = '900 12px sans-serif';
            ctx.fillText('▼', dx + tw / 2, dy - 6);
            ctx.restore();
          }
        });
      }

      // 计算当前出牌方的相对方向：0=下(自己), 1=右(下家), 2=上(对家), 3=左(上家)
      let activeRelDir = 0;
      if (mode === 'duo') {
        activeRelDir = round.turn === viewIdx ? 0 : 2;
      } else {
        activeRelDir = (round.turn - viewIdx + 4) % 4;
      }

      // 座位头像点击区辅助（点击对手头像直接弹出快捷甩道具条）
      function registerOpponentAvatarTap(seatIdx, ax, ay) {
        buttons.push({
          x: ax - 36,
          y: ay - 24,
          w: 72,
          h: 48,
          onTap: () => {
            if (selectedThrowProp) {
              triggerPropThrow(seatIdx, selectedThrowProp);
            } else if (mode === 'quad') {
              audio.button();
              closeTableDrawers();
              propTargetSeat = (propTargetSeat === seatIdx) ? -1 : seatIdx;
            }
          }
        });
      }

      function getSeatAvatarImg(seat) {
        return (seat && seat.avatarUrl && typeof platform.loadAvatarImage === 'function')
          ? platform.loadAvatarImage(seat.avatarUrl)
          : null;
      }

      // 座位头像、放大后的对手手牌与亮出副露 + 大尺寸牌河（支持真实微信头像！）
      if (mode === 'duo') {
        const topIdx = 1 - viewIdx;
        const topSeat = round.seats[topIdx];
        render.drawSeatAvatar(ctx, topSeat, 348, 34, round.turn === topIdx, getSeatAvatarImg(topSeat));
        registerOpponentAvatarTap(topIdx, 348, 34);
        for (let i = 0; i < topSeat.hand.length; i++) {
          render.drawTileBack(ctx, 390 + i * 21, 14, 20, 30, skin.tileBack);
        }
        if (topSeat.melds.length > 0) {
          const inlineX = 390 + topSeat.hand.length * 21 + 8;
          drawMeldGroup(topSeat.melds, inlineX, 10, 28, 38, { isOwn: false });
        }

        // 2人模式：超大 40x52 出牌区 + 中央方向轮盘
        render.drawCentralCompass(ctx, W / 2, 240, activeRelDir, round.wall.length, `第${curR}/${totR}局`);
        drawSeatDiscardZone(topIdx, 228, 86, 12, 2, 40, 52, 42, 54, false);
        drawSeatDiscardZone(viewIdx, 228, 286, 12, 2, 40, 52, 42, 54, false);
      } else {
        const rightIdx = (viewIdx + 1) % 4;
        const topIdx = (viewIdx + 2) % 4;
        const leftIdx = (viewIdx + 3) % 4;

        const topSeat = round.seats[topIdx];
        render.drawSeatAvatar(ctx, topSeat, 348, 34, round.turn === topIdx, getSeatAvatarImg(topSeat));
        registerOpponentAvatarTap(topIdx, 348, 34);
        for (let i = 0; i < topSeat.hand.length; i++) {
          render.drawTileBack(ctx, 390 + i * 21, 14, 20, 30, skin.tileBack);
        }
        if (topSeat.melds.length > 0) {
          const inlineX = 390 + topSeat.hand.length * 21 + 8;
          drawMeldGroup(topSeat.melds, inlineX, 10, 28, 38, { isOwn: false });
        }

        const leftSeat = round.seats[leftIdx];
        render.drawSeatAvatar(ctx, leftSeat, 44, 110, round.turn === leftIdx, getSeatAvatarImg(leftSeat));
        registerOpponentAvatarTap(leftIdx, 44, 110);
        for (let i = 0; i < leftSeat.hand.length; i++) {
          render.drawTileBack(ctx, 12, 140 + i * 14, 26, 13, skin.tileBack);
        }
        if (leftSeat.melds.length > 0) {
          drawMeldGroup(leftSeat.melds, 44, 140, 26, 36, { isOwn: false, vertical: true });
        }

        const rightSeat = round.seats[rightIdx];
        render.drawSeatAvatar(ctx, rightSeat, W - 44, 110, round.turn === rightIdx, getSeatAvatarImg(rightSeat));
        registerOpponentAvatarTap(rightIdx, W - 44, 110);
        for (let i = 0; i < rightSeat.hand.length; i++) {
          render.drawTileBack(ctx, W - 38, 140 + i * 14, 26, 13, skin.tileBack);
        }
        if (rightSeat.melds.length > 0) {
          drawMeldGroup(rightSeat.melds, W - 46, 140, 26, 36, { isOwn: false, vertical: true, alignRight: true });
        }

        // 4人模式：大幅放大出牌区（36x47 / 35x46，零重叠）+ 中央方向轮盘
        render.drawCentralCompass(ctx, W / 2, 240, activeRelDir, round.wall.length, `第${curR}/${totR}局`);
        drawSeatDiscardZone(topIdx, 309, 84, 9, 2, 36, 47, 38, 49, false);
        drawSeatDiscardZone(viewIdx, 309, 296, 9, 2, 36, 47, 38, 49, false);
        drawSeatDiscardZone(leftIdx, 156, 192, 7, 2, 35, 46, 37, 48, false);
        drawSeatDiscardZone(rightIdx, 542, 192, 7, 2, 35, 46, 37, 48, true);
      }

      if (round.bannerTimer > 0) {
        render.fillRR(ctx, W / 2 - 260, 52, 520, 30, 13, 'rgba(15, 23, 42, 0.95)', '#fde047', 1.5);
        ctx.fillStyle = '#fef08a';
        ctx.font = '800 13.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(round.bannerText, W / 2, 67.5);
      }

      // AI 正在自然思考时，在其头像旁显示「💭 思考中...」指示胶囊，节奏从容像真人
      if (round.phase === 'ai_think' && round.seats[round.turn] && !round.seats[round.turn].isHuman) {
        const aiPos = getSeatAvatarPos(round.turn, viewIdx);
        const dotCount = 1 + (Math.floor(Date.now() / 360) % 3);
        const tx = Math.max(54, Math.min(W - 54, aiPos.x));
        const ty = aiPos.y < 80 ? aiPos.y + 36 : aiPos.y - 36;
        render.fillRR(ctx, tx - 46, ty - 12, 92, 24, 10, 'rgba(15, 23, 42, 0.92)', '#fde047', 1.2);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#fef08a';
        ctx.font = '800 11.5px sans-serif';
        ctx.fillText(`💭 思考中${'.'.repeat(dotCount)}`, tx, ty + 0.5);
      }

      // 人类出牌/吃碰杠胡回合倒计时提醒（≤5秒红光闪烁预警，超时自动进入托管！）
      const isHumanWaiting = (round.phase === 'player_discard' || round.phase === 'claim_prompt')
        && round.activeHumanSeat === viewIdx
        && !round.autoPlay
        && round.handoffTarget < 0;
      if (isHumanWaiting && typeof round.turnCountdown === 'number') {
        const secLeft = Math.max(0, Math.ceil(round.turnCountdown));
        const urgent = secLeft <= 5;
        const warn = secLeft <= 8 && !urgent;
        const cdW = urgent ? 132 : 98;
        const cdX = W / 2 - cdW / 2;
        const cdY = 192;
        const bgCol = urgent ? 'rgba(225, 29, 72, 0.94)' : warn ? 'rgba(217, 119, 6, 0.92)' : 'rgba(15, 23, 42, 0.88)';
        const bdCol = urgent ? '#fecdd3' : warn ? '#fef08a' : '#38bdf8';
        render.fillRR(ctx, cdX, cdY, cdW, 30, 12, bgCol, bdCol, urgent ? 2 : 1.3);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 14px sans-serif';
        ctx.fillText(urgent ? `⏰ 快出牌 ${secLeft}s` : `⏱ 倒计时 ${secLeft}s`, W / 2, cdY + 15.5);
      }

      // 自己头像位于手牌左上方，把底部全宽留给超大号副露（46x64）与手牌（64x90）！
      render.drawSeatAvatar(ctx, me, 46, H - 124, round.turn === viewIdx, getSeatAvatarImg(me));
      const totalMeldTiles = me.melds.reduce((acc, m) => acc + ((m.tiles && m.tiles.length) || m.count || 3), 0);
      const meldTileW = totalMeldTiles > 12 ? 38 : 46;
      const meldTileH = Math.round(meldTileW * 1.4);
      const meldX = drawMeldGroup(me.melds, 14, H - meldTileH - 8, meldTileW, meldTileH, { isOwn: true });

      // 自己手牌（大幅放大至 64 x 90，占据全宽清晰醒目）
      const leftBound = me.melds.length > 0 ? meldX + 4 : 14;
      const availHandW = W - 14 - leftBound;
      const maxTileW = me.hand.length > 0
        ? Math.floor((availHandW - 14) / me.hand.length) - 2
        : 64;
      const tileW = Math.max(48, Math.min(64, maxTileW));
      const tileH = Math.round(tileW * 1.41);
      const handTotalW = me.hand.length * (tileW + 2) + 12;
      const handStartX = Math.max(leftBound, Math.round(leftBound + (availHandW - handTotalW) / 2));
      const handY = H - tileH - 6;

      me.hand.forEach((tid, idx) => {
        const tx = handStartX + idx * (tileW + 2);
        const isLastDrawn = Boolean(me.justDrew) && round.phase === 'player_discard' && idx === me.hand.length - 1;
        const gapX = isLastDrawn ? 16 : 0;
        const selected = round.selectedTileIdx === idx;
        render.drawTile(ctx, tid, tx + gapX, handY, tileW, tileH, {
          isWild: round.wildId >= 0 && tid === round.wildId,
          jiQiangBadge: getJiQiangBadge(tid),
          isDingque: Boolean(me.dingque && mj.getSuit(tid) === me.dingque),
          selected,
          highlight: isLastDrawn,
          lipColor: skin.tileLip,
          wildBadge: '混'
        });

        if (round.phase === 'player_discard' && !round.autoPlay && round.activeHumanSeat === viewIdx) {
          buttons.push({
            x: tx + gapX,
            y: selected ? handY - 14 : handY,
            w: tileW,
            h: tileH + 14,
            onTap: () => {
              if (round.selectedTileIdx === idx) {
                if (isCloudGuest()) {
                  if (guestPendingAction) return;
                  guestPendingAction = true;
                  guestPendingTimer = 3.0;
                  lastOptimisticDiscard = { tileId: tid, seatIdx: viewIdx, ts: Date.now() };
                  // 乐观更新本地手牌与牌河：双击瞬间出牌、立刻排序落河播音，消除网络往返迟滞与显示不一致
                  me.hand.splice(idx, 1);
                  me.justDrew = false;
                  me.hand = mj.sortHand(me.hand, round.wildId, me.dingque);
                  me.discards.push(tid);
                  if (!Array.isArray(round.discardHistory)) round.discardHistory = [];
                  round.discardHistory.push({ tileId: tid, fromSeat: viewIdx });
                  round.lastDiscard = { tileId: tid, fromSeat: viewIdx };
                  round.selectedTileIdx = -1;
                  round.activeHumanSeat = -1;
                  audio.discard();
                  audio.announceTile(tid);
                  sendCloudGuestAction('discard', { idx, tileId: tid });
                } else {
                  discardTile(viewIdx, idx);
                }
              } else {
                round.selectedTileIdx = idx;
                audio.tileTap();
                if (round.ruleset === 'liaoyang' && round.wildId >= 0 && tid === round.wildId) {
                  round.bannerText = '⚠️ 混牌不可打出（误打将本局禁胡且黄庄+2）！再点一次将强制打出';
                  round.bannerTimer = 3.0;
                }
              }
            }
          });
        }
      });

      // 听牌 + 实时番数预览条（支持最多7张行内展示；超过7张自动提供「全部N张 ▾」按钮展开完整多行网格！）
      let tingDetails = [];
      let tingLabel = '';
      const tingExtra = { discardedHun: me.discardedHun, jiTiles: round.jiQiangTiles, jiQiangTiles: round.jiQiangTiles };
      if (round.phase === 'player_discard' && round.selectedTileIdx >= 0) {
        const preview = [...me.hand];
        preview.splice(round.selectedTileIdx, 1);
        tingDetails = mj.getTingDetails(preview, me.melds, round.wildId, round.ruleset, me.dingque, tingExtra);
        tingLabel = '打出可听：';
      } else if (me.hand.length % 3 === 1) {
        tingDetails = mj.getTingDetails(me.hand, me.melds, round.wildId, round.ruleset, me.dingque, tingExtra);
        tingLabel = '已听牌：';
      }
      if (tingDetails.length === 0) uiTingExpandOpen = false;

      if (tingDetails.length > 0) {
        const maxInline = 7;
        const hasMoreTing = tingDetails.length > maxInline;
        const showList = tingDetails.slice(0, maxInline);
        const itemW = 80;
        const moreBtnW = hasMoreTing ? 96 : 0;
        const barW = 94 + showList.length * itemW + moreBtnW + 10;
        const bx = Math.max(10, W / 2 - barW / 2);
        const by = handY - 66;
        render.fillRR(ctx, bx, by, barW, 58, 14, 'rgba(15, 23, 42, 0.96)', '#38bdf8', 1.6);
        ctx.fillStyle = '#bae6fd';
        ctx.font = '800 13.5px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(tingLabel, bx + 10, by + 29.5);

        showList.forEach((td, i) => {
          const ix = bx + 90 + i * itemW;
          render.drawTile(ctx, td.tileId, ix, by + 5, 34, 48, { small: true, lipColor: skin.tileLip });
          ctx.fillStyle = '#fde047';
          ctx.font = '900 13.5px sans-serif';
          ctx.fillText(`${td.fan}番`, ix + 38, by + 19);
          ctx.fillStyle = '#cbd5e1';
          ctx.font = '700 11.5px sans-serif';
          ctx.fillText(`×${td.mult}`, ix + 38, by + 38);
        });

        if (hasMoreTing) {
          const mbx = bx + 90 + showList.length * itemW + 4;
          const mby = by + 11;
          render.fillRR(
            ctx,
            mbx,
            mby,
            moreBtnW - 6,
            36,
            10,
            uiTingExpandOpen ? '#38bdf8' : 'rgba(56, 189, 248, 0.28)',
            '#7dd3fc',
            1.3
          );
          ctx.textAlign = 'center';
          ctx.fillStyle = uiTingExpandOpen ? '#0f172a' : '#e0f2fe';
          ctx.font = '800 12.5px sans-serif';
          ctx.fillText(uiTingExpandOpen ? '收起 ▴' : `全部${tingDetails.length}张 ▾`, mbx + (moreBtnW - 6) / 2, mby + 18.5);
          buttons.push({
            x: mbx,
            y: mby,
            w: moreBtnW - 6,
            h: 36,
            onTap: () => {
              audio.button();
              const next = !uiTingExpandOpen;
              closeTableDrawers();
              uiTingExpandOpen = next;
            }
          });
        }
      }

      // 自动换行多行动作按钮渲染器（大字号立体质感，老人也能一秒按准！）
      function drawWrappedActionButtons(btnList, bottomY) {
        if (!btnList || btnList.length === 0) return;
        const maxRowW = W - 76;
        const gapX = 10;
        const rowH = 46;
        const rowGap = 8;
        const rows = [];
        let curRow = [];
        let curW = 0;
        btnList.forEach((b) => {
          const addW = curRow.length > 0 ? (gapX + b.w) : b.w;
          if (curRow.length > 0 && curW + addW > maxRowW) {
            rows.push(curRow);
            curRow = [b];
            curW = b.w;
          } else {
            curRow.push(b);
            curW += addW;
          }
        });
        if (curRow.length > 0) rows.push(curRow);

        const totalRows = rows.length;
        rows.forEach((rowBtns, rIdx) => {
          const ry = bottomY - (totalRows - 1 - rIdx) * (rowH + rowGap);
          const rw = rowBtns.reduce((acc, b) => acc + b.w, 0) + (rowBtns.length - 1) * gapX;
          let bx = W / 2 - rw / 2;
          rowBtns.forEach((b) => {
            const btnStyleMap = {
              '#f59e0b': { top: '#fbbf24', bottom: '#d97706', lip: '#92400e', stroke: '#fef08a' },
              '#e11d48': { top: '#fb7185', bottom: '#e11d48', lip: '#881337', stroke: '#fecdd3' },
              '#10b981': { top: '#34d399', bottom: '#059669', lip: '#065f46', stroke: '#a7f3d0' },
              '#0ea5e9': { top: '#38bdf8', bottom: '#0284c7', lip: '#075985', stroke: '#bae6fd' },
              '#8b5cf6': { top: '#a78bfa', bottom: '#7c3aed', lip: '#4c1d95', stroke: '#ddd6fe' },
              '#7c3aed': { top: '#a78bfa', bottom: '#6d28d9', lip: '#4c1d95', stroke: '#ddd6fe' },
              '#475569': { top: '#64748b', bottom: '#334155', lip: '#1e293b', stroke: '#cbd5e1' }
            };
            const st = btnStyleMap[b.col] || { top: b.col, bottom: b.col, lip: '#0f172a', stroke: '#ffffff' };
            render.drawGlossyBtn(ctx, bx, ry, b.w, rowH, 15, { ...st, lw: 1.5, shadow: true });
            if (b.previewTiles && b.previewTiles.length === 3) {
              ctx.fillStyle = '#ffffff';
              ctx.font = '800 13.5px sans-serif';
              ctx.textAlign = 'left';
              ctx.textBaseline = 'middle';
              ctx.fillText('🍃吃', bx + 8, ry + rowH / 2);
              b.previewTiles.forEach((tid, ti) => {
                render.drawTile(ctx, tid, bx + 44 + ti * 24, ry + 6, 23, 34, { small: true, lipColor: skin.tileLip });
              });
            } else {
              ctx.fillStyle = '#ffffff';
              ctx.font = '900 15.5px sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(b.label, bx + b.w / 2, ry + rowH / 2 + 0.5);
            }
            buttons.push({ x: bx, y: ry, w: b.w, h: rowH, onTap: b.onTap });
            bx += b.w + gapX;
          });
        });
      }

      // 托管开启时（含超时自动托管），在手牌正上方展示醒目大条，一键取消恢复手动出牌！
      if (round.autoPlay && !isCloudGuest()) {
        const barW = 420;
        const barH = 42;
        const bx = W / 2 - barW / 2;
        const by = handY - 52;
        render.drawGlossyBtn(ctx, bx, by, barW, barH, 14, {
          top: '#f59e0b',
          bottom: '#d97706',
          lip: '#92400e',
          stroke: '#fef08a',
          lw: 1.6,
          shadow: true
        });
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#0f172a';
        ctx.font = '900 15px sans-serif';
        ctx.fillText(
          round.timedOutAuto ? '🤖 超时掉线已自动托管 · 点此取消恢复手动' : '🤖 智能托管代打中 · 点此取消恢复手动',
          W / 2,
          by + barH / 2 + 0.5
        );
        buttons.push({
          x: bx,
          y: by,
          w: barW,
          h: barH,
          onTap: () => {
            audio.button();
            round.autoPlay = false;
            round.timedOutAuto = false;
            resetTurnTimer(round.phase === 'claim_prompt' ? CLAIM_TIMEOUT_SEC : TURN_TIMEOUT_SEC);
            round.bannerText = '✅ 已取消托管，恢复手动出牌！';
            round.bannerTimer = 2.4;
          }
        });
      }

      // 动作按钮区（自摸胡 / 旋风杠 / 喜杠 / 补杠 / 暗杠 / 吃碰杠胡过；多选项自动换行完整展示）
      const actionY = tingDetails.length > 0 ? handY - 114 : handY - 54;
      if (round.phase === 'player_discard' && !round.autoPlay && round.activeHumanSeat === viewIdx) {
        const canSelfHu = Boolean(mj.canHu(me.hand, round.wildId, me.dingque, {
          rulesetId: round.ruleset,
          melds: me.melds,
          discardedHun: me.discardedHun,
          isSelfDraw: true
        }));
        const actBtns = [];

        if (canSelfHu) {
          actBtns.push({
            label: round.lastActionWasKong ? '🌸 杠上开花!' : '🎉 自摸胡牌!',
            col: round.lastActionWasKong ? '#e11d48' : '#f59e0b',
            w: 132,
            onTap: () => {
              if (isCloudGuest()) {
                if (guestPendingAction) return;
                guestPendingAction = true;
                guestPendingTimer = 3.0;
                sendCloudGuestAction('hu', { isSelfDraw: true });
              } else {
                executeHumanHu(true);
              }
            }
          });
        }

        const spKongs = mj.getSpecialKongOptions(me.hand, round.ruleset, {
          isOpeningTurn: (me.discards || []).length === 0,
          wildId: round.wildId
        }).filter((opt) => opt.tiles.length < 4 || round.wall.length > round.wallLimit);
        spKongs.forEach((opt) => {
          actBtns.push({
            label: opt.label,
            col: '#7c3aed',
            w: Math.max(122, opt.label.length * 14 + 26),
            onTap: () => {
              if (isCloudGuest()) {
                if (guestPendingAction) return;
                guestPendingAction = true;
                guestPendingTimer = 3.0;
                sendCloudGuestAction('special_kong', { opt });
              } else {
                executeSpecialKong(opt);
              }
            }
          });
        });

        if (round.wall.length > round.wallLimit) {
          const addKongs = getAddKongTiles(me.hand, me.melds, round.wildId, me.dingque);
          addKongs.forEach((akTile) => {
            const lbl = `⚡ 补杠 ${mj.getTileName(akTile)}`;
            actBtns.push({
              label: lbl,
              col: '#0ea5e9',
              w: Math.max(118, lbl.length * 13 + 26),
              onTap: () => {
                if (isCloudGuest()) {
                  if (guestPendingAction) return;
                  guestPendingAction = true;
                  guestPendingTimer = 3.0;
                  sendCloudGuestAction('add_kong', { tileId: akTile });
                } else {
                  executeAddKong(akTile);
                }
              }
            });
          });

          const kongTiles = getConcealedKongTiles(me.hand, round.wildId, me.dingque);
          kongTiles.forEach((kongTile) => {
            const lbl = `⚡ 暗杠 ${mj.getTileName(kongTile)}`;
            actBtns.push({
              label: lbl,
              col: '#8b5cf6',
              w: Math.max(118, lbl.length * 13 + 26),
              onTap: () => {
                if (isCloudGuest()) {
                  if (guestPendingAction) return;
                  guestPendingAction = true;
                  guestPendingTimer = 3.0;
                  sendCloudGuestAction('concealed_kong', { tileId: kongTile });
                } else {
                  executeConcealedKong(kongTile);
                }
              }
            });
          });
        }

        drawWrappedActionButtons(actBtns, actionY);
      } else if (round.phase === 'claim_prompt' && !round.autoPlay && round.activeHumanSeat === viewIdx) {
        const sendClaim = (type, payload) => {
          if (guestPendingAction) return;
          guestPendingAction = true;
          guestPendingTimer = 3.0;
          sendCloudGuestAction(type, payload);
        };
        const opts = [];
        if (round.claimOptions.canHu) opts.push({ label: '🎉 胡牌!', col: '#f59e0b', w: 94, onTap: () => (isCloudGuest() ? sendClaim('hu', { isSelfDraw: false }) : executeHumanHu(false)) });
        if (round.claimOptions.canKong) opts.push({ label: '⚡ 明杠', col: '#8b5cf6', w: 88, onTap: () => (isCloudGuest() ? sendClaim('kong') : executeHumanPongOrKong(true)) });
        if (round.claimOptions.canPong) opts.push({ label: '✨ 碰', col: '#10b981', w: 78, onTap: () => (isCloudGuest() ? sendClaim('pong') : executeHumanPongOrKong(false)) });
        if (round.claimOptions.chiOptions && round.claimOptions.chiOptions.length > 0) {
          const allChi = round.claimOptions.chiOptions;
          allChi.forEach((co) => {
            const suitChar = co.tiles[0] < 9 ? '万' : co.tiles[0] < 18 ? '筒' : '条';
            const seqStr = `${(co.tiles[0] % 9) + 1}${(co.tiles[1] % 9) + 1}${(co.tiles[2] % 9) + 1}${suitChar}`;
            opts.push({
              label: allChi.length === 1 ? `🍃 吃(${seqStr})` : `🍃 吃${seqStr}`,
              previewTiles: allChi.length > 1 ? co.tiles : null,
              col: '#0ea5e9',
              w: allChi.length === 1 ? 104 : 122,
              onTap: () => (isCloudGuest() ? sendClaim('chi', { chiOpt: co }) : executeHumanChi(co))
            });
          });
        }
        opts.push({
          label: '过',
          col: '#475569',
          w: 72,
          onTap: () => {
            if (isCloudGuest()) {
              audio.button();
              sendClaim('pass');
              return;
            }
            audio.button();
            const nxt = nextActiveSeat(round.lastDiscard.fromSeat);
            round.turn = nxt;
            drawForSeat(nxt);
          }
        });
        drawWrappedActionButtons(opts, actionY);
      }

      // 右下角折叠按钮组：「💬 快捷语音喊话」 + 「🎁 互动整蛊道具」（默认仅占2个圆角小图标，极度清爽！）
      const propBtnX = W - 44;
      const propBtnY = H - 146;
      const chatBtnY = propBtnY - 40;

      render.fillRR(
        ctx,
        propBtnX,
        chatBtnY,
        36,
        34,
        11,
        uiChatOpen ? 'rgba(56, 189, 248, 0.92)' : 'rgba(15, 23, 42, 0.84)',
        uiChatOpen ? '#bae6fd' : 'rgba(255,255,255,0.26)',
        1.4
      );
      ctx.font = '16px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('💬', propBtnX + 18, chatBtnY + 17.5);
      buttons.push({
        x: propBtnX,
        y: chatBtnY,
        w: 36,
        h: 34,
        onTap: () => {
          audio.button();
          const next = !uiChatOpen;
          closeTableDrawers();
          selectedThrowProp = null;
          propTargetSeat = -1;
          uiChatOpen = next;
        }
      });

      const selPropObj = selectedThrowProp ? THROW_PROPS.find((p) => p.id === selectedThrowProp) : null;
      render.fillRR(
        ctx,
        propBtnX,
        propBtnY,
        36,
        34,
        11,
        (uiPropsOpen || selPropObj) ? 'rgba(245, 158, 11, 0.92)' : 'rgba(15, 23, 42, 0.84)',
        (uiPropsOpen || selPropObj) ? '#fef08a' : 'rgba(255,255,255,0.26)',
        1.4
      );
      ctx.font = '16px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(selPropObj ? selPropObj.icon : '🎁', propBtnX + 18, propBtnY + 17.5);
      buttons.push({
        x: propBtnX,
        y: propBtnY,
        w: 36,
        h: 34,
        onTap: () => {
          audio.button();
          if (selectedThrowProp) {
            selectedThrowProp = null;
            uiPropsOpen = false;
            return;
          }
          const next = !uiPropsOpen;
          closeTableDrawers();
          propTargetSeat = -1;
          uiPropsOpen = next;
        }
      });

      // ==================== 展开态折叠浮层 & 互动道具连击浮层（最顶层绘制，点击空白处一键收起） ====================
      const hasQuadPropPopup = mode === 'quad' && (Boolean(selectedThrowProp) || (propTargetSeat >= 0 && propTargetSeat !== viewIdx && Boolean(round.seats[propTargetSeat])));
      if (uiToolsOpen || uiRulesOpen || uiPropsOpen || uiChatOpen || uiTingExpandOpen || hasQuadPropPopup) {
        buttons.push({
          x: 0,
          y: 0,
          w: W,
          h: H,
          onTap: () => {
            closeTableDrawers();
            selectedThrowProp = null;
            propTargetSeat = -1;
          }
        });
      }

      // 4人模式快捷选择「甩给谁」浮层（展示消耗积分，支持无限连击，点✕或空白处收起！）
      if (mode === 'quad' && selectedThrowProp) {
        const prop = THROW_PROPS.find((p) => p.id === selectedThrowProp) || THROW_PROPS[0];
        const targets = [
          { idx: (viewIdx + 2) % 4, tag: '对家' },
          { idx: (viewIdx + 1) % 4, tag: '下家' },
          { idx: (viewIdx + 3) % 4, tag: '上家' }
        ];
        const popW = 198;
        const popH = 142;
        const popX = propBtnX - popW - 8;
        const popY = propBtnY - popH + 34;
        render.fillRR(ctx, popX, popY, popW, popH, 13, 'rgba(15, 23, 42, 0.96)', '#fde047', 1.6);
        buttons.push({ x: popX, y: popY, w: popW, h: popH, onTap: () => {} });

        ctx.textAlign = 'left';
        ctx.fillStyle = '#fde68a';
        ctx.font = '800 12.5px sans-serif';
        ctx.fillText(`${prop.icon} 甩给谁 (-${prop.cost}分)`, popX + 10, popY + 18);

        render.fillRR(ctx, popX + popW - 28, popY + 6, 22, 22, 6, 'rgba(71, 85, 105, 0.92)');
        ctx.textAlign = 'center';
        ctx.fillStyle = '#f8fafc';
        ctx.font = '800 12px sans-serif';
        ctx.fillText('✕', popX + popW - 17, popY + 17.5);
        buttons.push({
          x: popX + popW - 30,
          y: popY + 4,
          w: 26,
          h: 26,
          onTap: () => { audio.button(); selectedThrowProp = null; }
        });

        targets.forEach((tg, i) => {
          const ts = round.seats[tg.idx];
          if (!ts) return;
          const by = popY + 34 + i * 33;
          const isHot = propCombo.timer > 0 && propCombo.toSeat === tg.idx && propCombo.count >= 2;
          render.fillRR(
            ctx,
            popX + 8,
            by,
            popW - 16,
            29,
            8,
            isHot ? 'rgba(245, 158, 11, 0.38)' : 'rgba(30, 41, 59, 0.94)',
            isHot ? '#fde047' : 'rgba(255,255,255,0.22)',
            1.1
          );
          ctx.fillStyle = '#ffffff';
          ctx.font = '800 13px sans-serif';
          const comboTag = isHot ? ` ×${propCombo.count}` : '';
          ctx.fillText(`${ts.avatar} ${ts.name} (${tg.tag})${comboTag}`, popX + popW / 2, by + 15);
          buttons.push({
            x: popX + 8,
            y: by,
            w: popW - 16,
            h: 29,
            onTap: () => triggerPropThrow(tg.idx, selectedThrowProp, true)
          });
        });
      }

      // 4人模式直接点击某位对手头像后，在头像旁弹出「7款连击整蛊道具条」（标明 10/20 分消耗！）
      if (mode === 'quad' && propTargetSeat >= 0 && propTargetSeat !== viewIdx && round.seats[propTargetSeat]) {
        const ts = round.seats[propTargetSeat];
        const canAddFriend = Boolean(ts.isHuman && ts.playerId && ts.playerId !== save.profile.id && !(save.friends || []).some((f) => f.id === ts.playerId));
        const pos = getSeatAvatarPos(propTargetSeat, viewIdx);
        const barW = 296;
        const barH = 74;
        const bx = Math.max(12, Math.min(W - barW - 12, pos.x - barW / 2));
        const by = pos.y < 80 ? pos.y + 30 : pos.y - barH - 30;
        render.fillRR(ctx, bx, by, barW, barH, 13, 'rgba(15, 23, 42, 0.96)', '#f472b6', 1.6);
        buttons.push({ x: bx, y: by, w: barW, h: barH, onTap: () => {} });

        ctx.textAlign = 'left';
        ctx.fillStyle = '#fbcfe8';
        ctx.font = '800 12.5px sans-serif';
        const comboStr = (propCombo.timer > 0 && propCombo.toSeat === propTargetSeat && propCombo.count >= 2)
          ? ` 🔥×${propCombo.count}`
          : ' (10/20分·连击)';
        ctx.fillText(`甩给${ts.name}${comboStr}`, bx + 10, by + 16);

        if (canAddFriend) {
          const afX = bx + barW - 86;
          render.fillRR(ctx, afX, by + 5, 54, 22, 6, '#10b981');
          ctx.textAlign = 'center';
          ctx.fillStyle = '#0f172a';
          ctx.font = '800 11px sans-serif';
          ctx.fillText('+加好友', afX + 27, by + 16.5);
          buttons.push({
            x: afX,
            y: by + 4,
            w: 54,
            h: 24,
            onTap: () => {
              audio.button();
              if (cloud && cloud.isAvailable()) {
                cloud.sendFriendRequest(ts.playerId).then((r) => {
                  platform.showToast(r && r.ok ? `✅ 已向 ${ts.name} 发送好友申请` : '已记录到牌友录');
                });
              }
              upsertFriend({ id: ts.playerId, name: ts.name, avatar: ts.avatar, avatarUrl: ts.avatarUrl });
              round.bannerText = `✅ 已向同桌好友 ${ts.name} 发送加好友申请！`;
              round.bannerTimer = 2.6;
            }
          });
        }

        render.fillRR(ctx, bx + barW - 26, by + 5, 20, 20, 6, 'rgba(71, 85, 105, 0.92)');
        ctx.textAlign = 'center';
        ctx.fillStyle = '#f8fafc';
        ctx.font = '800 11px sans-serif';
        ctx.fillText('✕', bx + barW - 16, by + 15.5);
        buttons.push({
          x: bx + barW - 28,
          y: by + 3,
          w: 24,
          h: 24,
          onTap: () => { audio.button(); propTargetSeat = -1; }
        });

        THROW_PROPS.forEach((em, idx) => {
          const ix = bx + 10 + idx * 40;
          const iy = by + 30;
          render.fillRR(ctx, ix, iy, 36, 36, 8, 'rgba(30, 41, 59, 0.94)', 'rgba(255,255,255,0.24)', 1);
          ctx.font = '16px sans-serif';
          ctx.fillText(em.icon, ix + 18, iy + 13);
          ctx.fillStyle = em.cost >= 20 ? '#fde047' : '#cbd5e1';
          ctx.font = '700 9.5px sans-serif';
          ctx.fillText(`${em.cost}分`, ix + 18, iy + 29);
          buttons.push({
            x: ix,
            y: iy,
            w: 36,
            h: 36,
            onTap: () => triggerPropThrow(propTargetSeat, em.id, true)
          });
        });
      }

      // 0. 展开态：全部可胡牌与番数完整网格浮层
      if (uiTingExpandOpen && tingDetails.length > 0) {
        const cols = Math.min(8, tingDetails.length);
        const rows = Math.ceil(tingDetails.length / cols);
        const cellW = 84;
        const cellH = 56;
        const pad = 14;
        const pw = pad * 2 + cols * cellW;
        const ph = 44 + rows * cellH + pad;
        const px = W / 2 - pw / 2;
        const py = Math.max(66, handY - 72 - ph);
        render.fillRR(ctx, px, py, pw, ph, 16, 'rgba(15, 23, 42, 0.97)', '#38bdf8', 1.8);
        buttons.push({ x: px, y: py, w: pw, h: ph, onTap: () => {} });

        ctx.textAlign = 'left';
        ctx.fillStyle = '#fde68a';
        ctx.font = '800 15px sans-serif';
        ctx.fillText(`🎯 ${tingLabel}共可胡 ${tingDetails.length} 种牌`, px + pad, py + 23);

        render.fillRR(ctx, px + pw - 66, py + 10, 52, 26, 7, '#475569');
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 12.5px sans-serif';
        ctx.fillText('收起', px + pw - 40, py + 23.5);
        buttons.push({
          x: px + pw - 66,
          y: py + 10,
          w: 52,
          h: 26,
          onTap: () => { audio.button(); uiTingExpandOpen = false; }
        });

        tingDetails.forEach((td, i) => {
          const r = Math.floor(i / cols);
          const c = i % cols;
          const ix = px + pad + c * cellW;
          const iy = py + 42 + r * cellH;
          render.drawTile(ctx, td.tileId, ix + 2, iy + 2, 34, 48, { small: true, lipColor: skin.tileLip });
          ctx.textAlign = 'left';
          ctx.fillStyle = '#fde047';
          ctx.font = '900 13px sans-serif';
          ctx.fillText(`${td.fan}番`, ix + 40, iy + 18);
          ctx.fillStyle = '#cbd5e1';
          ctx.font = '700 11.5px sans-serif';
          ctx.fillText(`×${td.mult}`, ix + 40, iy + 36);
        });
      }

      // 1. 展开态：右上角工具抽屉（精简收纳：邀请好友 / 托管 / ⚙️音画设置 / 玩法规则 / 重开 / 大厅）
      if (uiToolsOpen) {
        const drawerItems = [
          {
            label: '👥 邀请好友',
            bg: 'rgba(16, 185, 129, 0.34)',
            fg: '#a7f3d0',
            onTap: openInGameInvitePanel
          },
          {
            label: round.autoPlay ? '🤖 取消托管' : '🤖 开启托管',
            bg: round.autoPlay ? '#10b981' : 'rgba(30, 41, 59, 0.95)',
            fg: round.autoPlay ? '#0f172a' : '#f8fafc',
            onTap: () => {
              if (isCloudGuest()) return;
              round.autoPlay = !round.autoPlay;
              round.timedOutAuto = false;
              if (!round.autoPlay) resetTurnTimer(round.phase === 'claim_prompt' ? CLAIM_TIMEOUT_SEC : TURN_TIMEOUT_SEC);
              round.autoTimer = 0.55;
              audio.button();
              uiToolsOpen = false;
            }
          },
          {
            label: '⚙️ 音效与音乐',
            bg: 'rgba(245, 158, 11, 0.28)',
            fg: '#fde68a',
            onTap: () => {
              audio.button();
              uiToolsOpen = false;
              showSettingsModal = true;
            }
          },
          {
            label: '📖 玩法规则',
            bg: 'rgba(30, 41, 59, 0.95)',
            fg: '#bae6fd',
            onTap: () => {
              audio.button();
              uiToolsOpen = false;
              rulesTab = round.ruleset;
              rulesPage = 0;
              showRulesModal = true;
            }
          }
        ];
        if (!isCloudGuest()) {
          drawerItems.push({
            label: '↺ 重新开局',
            bg: 'rgba(30, 41, 59, 0.95)',
            fg: '#fca5a5',
            onTap: () => {
              audio.button();
              uiToolsOpen = false;
              startMatch(mode, {
                opponent: round.opponentProfile,
                roomCode: round.roomCode,
                cloudOnline: round.cloudOnline,
                cloudSeats: inviteRoom && inviteRoom.cloudReady ? inviteRoom.seats : null,
                hotseat: round.hotseat,
                totalRounds: match ? match.totalRounds : save.matchRounds
              });
            }
          });
        }
        drawerItems.push({
          label: '🏠 返回大厅',
          bg: 'rgba(51, 65, 85, 0.95)',
          fg: '#fde68a',
          onTap: () => {
            audio.button();
            closeTableDrawers();
            if (cloud) cloud.closeWatcher();
            screen = 'menu';
          }
        });

        const cols = 2;
        const rows = Math.ceil(drawerItems.length / cols);
        const cellW = 112;
        const cellH = 38;
        const gap = 8;
        const pad = 10;
        const pw = pad * 2 + cols * cellW + (cols - 1) * gap;
        const ph = pad * 2 + rows * cellH + (rows - 1) * gap;
        const px = W - 12 - pw;
        const py = topBtnY + 40;
        render.fillRR(ctx, px, py, pw, ph, 14, 'rgba(15, 23, 42, 0.96)', '#38bdf8', 1.6);

        drawerItems.forEach((item, i) => {
          const r = Math.floor(i / cols);
          const c = i % cols;
          const isLastOdd = (i === drawerItems.length - 1) && (drawerItems.length % 2 === 1);
          const bw = isLastOdd ? (cellW * 2 + gap) : cellW;
          const bx = px + pad + c * (cellW + gap);
          const by = py + pad + r * (cellH + gap);
          render.fillRR(ctx, bx, by, bw, cellH, 9, item.bg, 'rgba(255,255,255,0.2)', 1);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = item.fg;
          ctx.font = '800 13px sans-serif';
          ctx.fillText(item.label, bx + bw / 2, by + cellH / 2 + 0.5);
          buttons.push({ x: bx, y: by, w: bw, h: cellH, onTap: item.onTap });
        });
      }

      // 2. 展开态：左上角胡牌门槛 & 辽阳鸡牌详情浮层（大字号清晰展示）
      if (uiRulesOpen) {
        const pw = 246;
        const hasJi = round.ruleset === 'liaoyang' && round.jiQiangTiles && round.jiQiangTiles.length > 0;
        const statusRows = Math.ceil(ruleStatus.length / 2);
        const ph = 42 + statusRows * 32 + (hasJi ? 64 : 0) + 40;
        const px = 10;
        const py = 78;
        render.fillRR(ctx, px, py, pw, ph, 14, 'rgba(15, 23, 42, 0.96)', '#38bdf8', 1.6);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#fde68a';
        ctx.font = '800 14px sans-serif';
        ctx.fillText(`📋 ${cfg.name} · 实时门槛`, px + 12, py + 20);

        let cy = py + 40;
        ruleStatus.forEach((st, i) => {
          const c = i % 2;
          const r = Math.floor(i / 2);
          const bx = px + 10 + c * 114;
          const by = cy + r * 32;
          render.fillRR(
            ctx,
            bx,
            by,
            108,
            27,
            8,
            st.ok ? 'rgba(16, 185, 129, 0.3)' : 'rgba(30, 41, 59, 0.92)',
            st.ok ? '#34d399' : 'rgba(148, 163, 184, 0.4)',
            1.1
          );
          ctx.textAlign = 'center';
          ctx.fillStyle = st.ok ? '#a7f3d0' : '#f1f5f9';
          ctx.font = '800 12.5px sans-serif';
          ctx.fillText(`${st.label} ${st.ok ? '✓已达' : '·未达'}`, bx + 54, by + 14);
        });
        cy += statusRows * 32 + 6;

        if (hasJi) {
          ctx.textAlign = 'left';
          ctx.fillStyle = '#fecdd3';
          ctx.font = '800 12.5px sans-serif';
          ctx.fillText('🐓 本局鸡牌 (每张+1番)：', px + 12, cy + 10);
          round.jiQiangTiles.forEach((tid, idx) => {
            render.drawTile(ctx, tid, px + 14 + idx * 38, cy + 22, 28, 38, { small: true, lipColor: skin.tileLip });
          });
          cy += 64;
        }

        render.fillRR(ctx, px + 10, py + ph - 36, pw - 20, 28, 8, 'rgba(56, 189, 248, 0.26)', '#38bdf8', 1.1);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#e0f2fe';
        ctx.font = '800 12.5px sans-serif';
        ctx.fillText('📖 查看完整算番说明', px + pw / 2, py + ph - 21.5);
        buttons.push({
          x: px + 10,
          y: py + ph - 36,
          w: pw - 20,
          h: 28,
          onTap: () => {
            audio.button();
            uiRulesOpen = false;
            rulesTab = round.ruleset;
            rulesPage = 0;
            showRulesModal = true;
          }
        });
      }

      // 3. 展开态：右下角 7 款整蛊/互动甩道具抽屉（标明 10/20 积分消耗）
      if (uiPropsOpen) {
        const barW = 296;
        const barH = 66;
        const bx = propBtnX - barW - 8;
        const by = propBtnY - 20;
        render.fillRR(ctx, bx, by, barW, barH, 13, 'rgba(15, 23, 42, 0.96)', '#f472b6', 1.6);
        buttons.push({ x: bx, y: by, w: barW, h: barH, onTap: () => {} });

        ctx.textAlign = 'left';
        ctx.fillStyle = '#fbcfe8';
        ctx.font = '800 11.5px sans-serif';
        ctx.fillText('🎁 选互动道具（前4款10分 · 整蛊20分）', bx + 10, by + 14);

        THROW_PROPS.forEach((em, idx) => {
          const ix = bx + 10 + idx * 40;
          const iy = by + 24;
          render.fillRR(ctx, ix, iy, 36, 36, 9, 'rgba(30, 41, 59, 0.94)', 'rgba(255,255,255,0.24)', 1);
          ctx.font = '16px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(em.icon, ix + 18, iy + 13);
          ctx.fillStyle = em.cost >= 20 ? '#fde047' : '#cbd5e1';
          ctx.font = '700 9.5px sans-serif';
          ctx.fillText(`${em.cost}分`, ix + 18, iy + 29);
          buttons.push({
            x: ix,
            y: iy,
            w: 36,
            h: 36,
            onTap: () => {
              if (mode === 'duo') {
                triggerPropThrow(1 - viewIdx, em.id, true);
                return;
              }
              uiPropsOpen = false;
              audio.button();
              selectedThrowProp = em.id;
              propTargetSeat = -1;
            }
          });
        });
      }

      // 4. 展开态：右下角「💬 东北话 / 普通话快捷语音喊话」抽屉（大字号长辈一眼看清！）
      if (uiChatOpen) {
        const cols = 2;
        const cellW = 198;
        const cellH = 36;
        const gap = 8;
        const pad = 10;
        const pw = pad * 2 + cols * cellW + gap;
        const ph = 36 + Math.ceil(QUICK_CHATS.length / cols) * (cellH + gap) + pad;
        const px = propBtnX - pw - 8;
        const py = Math.max(66, chatBtnY - ph + 34);
        render.fillRR(ctx, px, py, pw, ph, 14, 'rgba(15, 23, 42, 0.96)', '#38bdf8', 1.6);
        buttons.push({ x: px, y: py, w: pw, h: ph, onTap: () => {} });

        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#fde68a';
        ctx.font = '800 13.5px sans-serif';
        const vInfo = typeof audio.getVoiceStyleInfo === 'function' ? audio.getVoiceStyleInfo() : { shortName: '东北话' };
        ctx.fillText(`💬 快捷语音喊话 (${vInfo.shortName || '普通话'})`, px + 12, py + 19);

        QUICK_CHATS.forEach((ch, i) => {
          const r = Math.floor(i / cols);
          const c = i % cols;
          const bx = px + pad + c * (cellW + gap);
          const by = py + 36 + r * (cellH + gap);
          render.fillRR(ctx, bx, by, cellW, cellH, 9, 'rgba(30, 41, 59, 0.94)', 'rgba(255,255,255,0.2)', 1);
          ctx.textAlign = 'left';
          ctx.fillStyle = '#ffffff';
          ctx.font = '700 12.5px sans-serif';
          ctx.fillText(ch.short, bx + 9, by + cellH / 2 + 0.5);
          buttons.push({
            x: bx,
            y: by,
            w: cellW,
            h: cellH,
            onTap: () => {
              uiChatOpen = false;
              sendQuickChat(ch, viewIdx, true);
            }
          });
        });
      }
    }

    function drawDingqueOverlay() {
      const me = round.seats[0];
      const rec = mj.pickRecommendedDingque(me.hand);
      render.fillRR(ctx, W / 2 - 220, 145, 440, 165, 20, 'rgba(15, 23, 42, 0.94)', '#f43f5e', 2);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fecdd3';
      ctx.font = '800 18px sans-serif';
      ctx.fillText('🌶️ 四川麻将 · 选择本局定缺花色', W / 2, 178);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '500 12.5px sans-serif';
      ctx.fillText('打完缺门花色才能胡牌（已自动标出最少的一门）', W / 2, 204);

      const suits = [
        { key: 'wan', label: '缺 万', col: '#f43f5e' },
        { key: 'tong', label: '缺 筒', col: '#3b82f6' },
        { key: 'tiao', label: '缺 条', col: '#10b981' }
      ];
      suits.forEach((s, i) => {
        const bx = W / 2 - 175 + i * 122;
        const isRec = s.key === rec;
        render.fillRR(ctx, bx, 230, 106, 56, 14, s.col, isRec ? '#fde047' : '#ffffff', isRec ? 2.5 : 1.2);
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 16px sans-serif';
        ctx.fillText(s.label, bx + 53, 253);
        if (isRec) {
          ctx.fillStyle = '#fef08a';
          ctx.font = '700 10.5px sans-serif';
          ctx.fillText('★ 智能推荐', bx + 53, 273);
        }
        buttons.push({ x: bx, y: 230, w: 106, h: 56, onTap: () => confirmHumanDingque(s.key) });
      });
    }

    function drawRulesModal() {
      ctx.fillStyle = 'rgba(5, 10, 20, 0.82)';
      ctx.fillRect(0, 0, W, H);

      const mw = 800;
      const mh = 468;
      const mx = (W - mw) / 2;
      const my = (H - mh) / 2;
      render.drawPanelFrame(ctx, mx, my, mw, mh, 22, { accent: '#38bdf8', headerH: 54 });

      buttons.push({ x: 0, y: 0, w: W, h: H, onTap: () => { audio.button(); showRulesModal = false; } });
      buttons.push({ x: mx, y: my, w: mw, h: mh, onTap: () => {} });

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fde68a';
      ctx.font = '900 20px sans-serif';
      ctx.fillText('📖 麻将玩法与算番规则说明', mx + 24, my + 28);

      // 关闭按钮
      render.fillRR(ctx, mx + mw - 88, my + 12, 66, 32, 10, '#475569', 'rgba(255,255,255,0.22)', 1);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('关闭', mx + mw - 55, my + 28.5);
      buttons.push({ x: mx + mw - 88, y: my + 12, w: 66, h: 32, onTap: () => { audio.button(); showRulesModal = false; } });

      // 4个玩法大字页签
      const tabW = 180;
      const tabGap = 10;
      ['shenyang', 'liaoyang', 'jiajiawan', 'sichuan'].forEach((rk, i) => {
        const tx = mx + 24 + i * (tabW + tabGap);
        const active = rulesTab === rk;
        render.fillRR(
          ctx,
          tx,
          my + 64,
          tabW,
          36,
          11,
          active ? '#38bdf8' : 'rgba(30, 41, 59, 0.94)',
          active ? '#e0f2fe' : 'rgba(255,255,255,0.16)',
          1.2
        );
        ctx.fillStyle = active ? '#0f172a' : '#f1f5f9';
        ctx.font = '800 14.5px sans-serif';
        ctx.fillText(mj.RULESETS[rk].name, tx + tabW / 2, my + 82.5);
        buttons.push({
          x: tx,
          y: my + 64,
          w: tabW,
          h: 36,
          onTap: () => {
            audio.button();
            rulesTab = rk;
            rulesPage = 0;
          }
        });
      });

      const cfg = mj.RULESETS[rulesTab] || mj.RULESETS.shenyang;
      const innerX = mx + 24;
      const innerW = mw - 48;

      // 玩法特色副标题（自动换行，杜绝溢出）
      ctx.textAlign = 'left';
      ctx.fillStyle = '#7dd3fc';
      ctx.font = '800 14.5px sans-serif';
      const tagLines = render.wrapText(ctx, `✦ ${cfg.tag}`, innerW - 16);
      let curY = my + 114;
      tagLines.forEach((tl) => {
        ctx.fillText(tl, innerX + 4, curY);
        curY += 20;
      });
      curY += 4;

      // 将每条规则说明按实际画布宽度自动换行成卡片，并自动分页（绝不横向或纵向溢出屏幕！）
      const bodyFont = '600 14.5px sans-serif';
      ctx.font = bodyFont;
      const textMaxW = innerW - 32;
      const lineH = 22;
      const cardPadY = 10;
      const cardGap = 8;
      const footerTop = my + mh - 50;
      const availH = footerTop - curY - 6;

      const cards = (cfg.rulesDetail || []).map((line) => {
        const lines = render.wrapText(ctx, line, textMaxW);
        const h = lines.length * lineH + cardPadY * 2;
        return { lines, h };
      });

      const pages = [];
      let curPageCards = [];
      let usedH = 0;
      cards.forEach((cd) => {
        const addH = (curPageCards.length > 0 ? cardGap : 0) + cd.h;
        if (curPageCards.length > 0 && usedH + addH > availH) {
          pages.push(curPageCards);
          curPageCards = [cd];
          usedH = cd.h;
        } else {
          curPageCards.push(cd);
          usedH += addH;
        }
      });
      if (curPageCards.length > 0) pages.push(curPageCards);
      const totalPages = Math.max(1, pages.length);
      if (rulesPage >= totalPages) rulesPage = totalPages - 1;
      if (rulesPage < 0) rulesPage = 0;

      let drawY = curY;
      (pages[rulesPage] || []).forEach((cd) => {
        render.fillRR(ctx, innerX, drawY, innerW, cd.h, 11, 'rgba(30, 41, 59, 0.78)', 'rgba(148, 163, 184, 0.22)', 1);
        ctx.textAlign = 'left';
        ctx.fillStyle = '#f8fafc';
        ctx.font = bodyFont;
        cd.lines.forEach((ln, li) => {
          ctx.fillText(ln, innerX + 16, drawY + cardPadY + li * lineH + lineH / 2);
        });
        drawY += cd.h + cardGap;
      });

      // 底部操作栏：翻页按钮 + 简明贴士（严格限制宽度不溢出）
      const footY = footerTop + 20;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fcd34d';
      ctx.font = '700 13px sans-serif';
      const tipMaxW = totalPages > 1 ? innerW - 252 : innerW;
      const tipLine = render.wrapText(ctx, '💡 点击手牌实时预览听牌与番数；右上角可开托管！', tipMaxW)[0] || '';
      ctx.fillText(tipLine, innerX + 4, footY);

      if (totalPages > 1) {
        const prevX = mx + mw - 246;
        const nextX = mx + mw - 108;
        const hasPrev = rulesPage > 0;
        const hasNext = rulesPage < totalPages - 1;

        render.fillRR(ctx, prevX, footY - 16, 84, 32, 9, hasPrev ? '#0284c7' : 'rgba(51, 65, 85, 0.65)', hasPrev ? '#bae6fd' : 'rgba(255,255,255,0.12)', 1);
        ctx.textAlign = 'center';
        ctx.fillStyle = hasPrev ? '#ffffff' : '#64748b';
        ctx.font = '800 13px sans-serif';
        ctx.fillText('◀ 上一页', prevX + 42, footY + 0.5);
        if (hasPrev) {
          buttons.push({ x: prevX, y: footY - 16, w: 84, h: 32, onTap: () => { audio.button(); rulesPage -= 1; } });
        }

        ctx.fillStyle = '#e2e8f0';
        ctx.font = '800 13px sans-serif';
        ctx.fillText(`${rulesPage + 1} / ${totalPages}`, prevX + 111, footY + 0.5);

        render.fillRR(ctx, nextX, footY - 16, 84, 32, 9, hasNext ? '#0284c7' : 'rgba(51, 65, 85, 0.65)', hasNext ? '#bae6fd' : 'rgba(255,255,255,0.12)', 1);
        ctx.fillStyle = hasNext ? '#ffffff' : '#64748b';
        ctx.font = '800 13px sans-serif';
        ctx.fillText('下一页 ▶', nextX + 42, footY + 0.5);
        if (hasNext) {
          buttons.push({ x: nextX, y: footY - 16, w: 84, h: 32, onTap: () => { audio.button(); rulesPage += 1; } });
        }
      }
    }

    /**
     * ⚙️ 独立设置中心弹窗（统一收纳：声音总开关 / 打牌语音播报 / 背景音乐选择 / 账号与防掉线说明）
     */
    function drawSettingsModal() {
      ctx.fillStyle = 'rgba(5, 10, 20, 0.82)';
      ctx.fillRect(0, 0, W, H);

      const mw = 656;
      const mh = 428;
      const mx = (W - mw) / 2;
      const my = (H - mh) / 2;
      render.drawPanelFrame(ctx, mx, my, mw, mh, 22, { accent: '#38bdf8', headerH: 54 });

      buttons.push({ x: 0, y: 0, w: W, h: H, onTap: () => { audio.button(); showSettingsModal = false; } });
      buttons.push({ x: mx, y: my, w: mw, h: mh, onTap: () => {} });

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fde68a';
      ctx.font = '900 20px sans-serif';
      ctx.fillText('⚙️ 游戏设置', mx + 24, my + 28);

      render.fillRR(ctx, mx + mw - 88, my + 12, 66, 32, 10, '#475569', 'rgba(255,255,255,0.22)', 1);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('关闭', mx + mw - 55, my + 28.5);
      buttons.push({ x: mx + mw - 88, y: my + 12, w: 66, h: 32, onTap: () => { audio.button(); showSettingsModal = false; } });

      // 1. 声音总开关
      const row1Y = my + 74;
      render.drawGlassCard(ctx, mx + 24, row1Y, mw - 48, 58, 13, { border: 'rgba(255,255,255,0.16)', lw: 1.1 });
      ctx.textAlign = 'left';
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 15.5px sans-serif';
      ctx.fillText('🔊 声音与音效总开关', mx + 42, row1Y + 29.5);

      const muteOpts = [
        { val: false, label: '🔊 开启声音' },
        { val: true, label: '🔇 全部静音' }
      ];
      muteOpts.forEach((opt, i) => {
        const bx = mx + mw - 278 + i * 124;
        const active = Boolean(save.muted) === opt.val;
        render.fillRR(
          ctx,
          bx,
          row1Y + 11,
          114,
          36,
          10,
          active ? (opt.val ? '#64748b' : '#10b981') : 'rgba(30, 41, 59, 0.92)',
          active ? '#ffffff' : 'rgba(255,255,255,0.18)',
          1.2
        );
        ctx.textAlign = 'center';
        ctx.fillStyle = active ? (opt.val ? '#ffffff' : '#0f172a') : '#cbd5e1';
        ctx.font = '800 13.5px sans-serif';
        ctx.fillText(opt.label, bx + 57, row1Y + 29.5);
        buttons.push({
          x: bx,
          y: row1Y + 11,
          w: 114,
          h: 36,
          onTap: () => {
            if (Boolean(save.muted) !== opt.val) toggleSound();
            else audio.tileTap();
          }
        });
      });

      // 2. 打牌语音播报音色
      const row2Y = row1Y + 70;
      render.drawGlassCard(ctx, mx + 24, row2Y, mw - 48, 66, 13, { border: 'rgba(251, 191, 36, 0.25)', lw: 1.1 });
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fde68a';
      ctx.font = '800 15.5px sans-serif';
      ctx.fillText('🎙️ 打牌语音播报', mx + 42, row2Y + 33.5);

      const voiceList = (audio && Array.isArray(audio.VOICE_STYLES) && audio.VOICE_STYLES.length > 0)
        ? audio.VOICE_STYLES
        : [{ id: 'sweet', name: '甜美普通话' }, { id: 'dongbei', name: '地道东北话' }];
      voiceList.forEach((vs, i) => {
        const bx = mx + mw - 318 + i * 144;
        const active = save.voiceStyle === vs.id;
        render.fillRR(
          ctx,
          bx,
          row2Y + 14,
          134,
          38,
          10,
          active ? '#f59e0b' : 'rgba(30, 41, 59, 0.92)',
          active ? '#fef08a' : 'rgba(255,255,255,0.18)',
          1.2
        );
        ctx.textAlign = 'center';
        ctx.fillStyle = active ? '#0f172a' : '#f1f5f9';
        ctx.font = '800 13.5px sans-serif';
        ctx.fillText(vs.name, bx + 67, row2Y + 33.5);
        buttons.push({
          x: bx,
          y: row2Y + 14,
          w: 134,
          h: 38,
          onTap: () => {
            save.voiceStyle = vs.id;
            if (typeof audio.setVoiceStyle === 'function') audio.setVoiceStyle(vs.id);
            audio.tileTap();
            if (typeof audio.announceAction === 'function') audio.announceAction('hu');
            persist();
          }
        });
      });

      // 3. 背景音乐选择
      const row3Y = row2Y + 78;
      render.drawGlassCard(ctx, mx + 24, row3Y, mw - 48, 92, 13, { border: 'rgba(52, 211, 153, 0.25)', lw: 1.1 });
      ctx.textAlign = 'left';
      ctx.fillStyle = '#a7f3d0';
      ctx.font = '800 15.5px sans-serif';
      ctx.fillText('🎵 背景音乐选择', mx + 42, row3Y + 24);

      const bgmTracks = (audio && Array.isArray(audio.BGM_TRACKS) && audio.BGM_TRACKS.length > 0)
        ? audio.BGM_TRACKS
        : [{ id: 'guzheng', name: '🎋 江南丝竹' }, { id: 'off', name: '🔇 关闭音乐' }];
      const trackW = Math.floor((mw - 84 - (bgmTracks.length - 1) * 10) / Math.max(1, bgmTracks.length));
      bgmTracks.forEach((tr, idx) => {
        const bx = mx + 42 + idx * (trackW + 10);
        const by = row3Y + 44;
        const active = save.bgm === tr.id;
        render.fillRR(
          ctx,
          bx,
          by,
          trackW,
          36,
          10,
          active ? '#34d399' : 'rgba(30, 41, 59, 0.92)',
          active ? '#ffffff' : 'rgba(255,255,255,0.2)',
          1.2
        );
        ctx.textAlign = 'center';
        ctx.fillStyle = active ? '#0f172a' : '#f8fafc';
        ctx.font = '800 13.5px sans-serif';
        ctx.fillText(tr.name, bx + trackW / 2, by + 18.5);
        buttons.push({
          x: bx,
          y: by,
          w: trackW,
          h: 36,
          onTap: () => {
            save.bgm = tr.id;
            if (typeof audio.setBgm === 'function') audio.setBgm(tr.id);
            if (tr.id !== 'off' && typeof audio.unlockAndStartBgm === 'function') audio.unlockAndStartBgm();
            audio.tileTap();
            persist();
          }
        });
      });

      // 4. 掉线超时自动托管说明 + 个人昵称快捷修改
      const row4Y = row3Y + 104;
      render.drawGlassCard(ctx, mx + 24, row4Y, mw - 48, 66, 13, { border: 'rgba(255,255,255,0.14)', lw: 1 });
      ctx.textAlign = 'left';
      ctx.fillStyle = '#bae6fd';
      ctx.font = '800 14px sans-serif';
      ctx.fillText(`⏱️ 防掉线护航：超 ${TURN_TIMEOUT_SEC} 秒未出牌自动切入 AI 托管，随时可点取消`, mx + 42, row4Y + 23);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '700 12.5px sans-serif';
      ctx.fillText(`当前玩家：${save.profile.name} (ID:${save.profile.shortId})`, mx + 42, row4Y + 47);

      const editX = mx + mw - 134;
      render.fillRR(ctx, editX, row4Y + 28, 94, 30, 9, 'rgba(56, 189, 248, 0.24)', '#38bdf8', 1.1);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#e0f2fe';
      ctx.font = '800 12.5px sans-serif';
      ctx.fillText('✏️ 修改昵称', editX + 47, row4Y + 43.5);
      buttons.push({ x: editX, y: row4Y + 28, w: 94, h: 30, onTap: promptEditNickname });
    }

    /**
     * 「碰碰屋」免费装扮商城（牌桌主题 / 麻将牌背 / 胡牌特效）+ 稀有牌型图鉴墙（纯积分兑换，100% 合规）
     */
    function drawShopModal() {
      ctx.fillStyle = 'rgba(5, 10, 20, 0.8)';
      ctx.fillRect(0, 0, W, H);

      const mw = 720;
      const mh = 456;
      const mx = (W - mw) / 2;
      const my = (H - mh) / 2;
      render.drawPanelFrame(ctx, mx, my, mw, mh, 22, { accent: '#fbbf24', headerH: 48 });

      buttons.push({ x: 0, y: 0, w: W, h: H, onTap: () => { audio.button(); showShopModal = false; } });
      buttons.push({ x: mx, y: my, w: mw, h: mh, onTap: () => {} });

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fde68a';
      ctx.font = '800 18px sans-serif';
      ctx.fillText('🏠 饭饭碰碰屋 · 装扮与图鉴', mx + 22, my + 28);

      // 当前可用积分展示
      render.fillRR(ctx, mx + mw - 210, my + 14, 126, 28, 10, 'rgba(245, 158, 11, 0.22)', '#fbbf24', 1);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fde047';
      ctx.font = '800 12px sans-serif';
      ctx.fillText(`🏅 积分 ${save.beans}`, mx + mw - 147, my + 28.5);

      // 关闭按钮
      render.fillRR(ctx, mx + mw - 72, my + 14, 52, 28, 9, '#475569');
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 11.5px sans-serif';
      ctx.fillText('关闭', mx + mw - 46, my + 28.5);
      buttons.push({ x: mx + mw - 72, y: my + 14, w: 52, h: 28, onTap: () => { audio.button(); showShopModal = false; } });

      // 2个页签：装扮商城 / 稀有牌型图鉴
      const unlockedCnt = HAND_CODEX.filter((c) => (save.codex[c.id] || 0) > 0).length;
      const tabs = [
        { id: 'shop', label: '🎨 碰碰屋装扮（免费积分兑换）' },
        { id: 'codex', label: `🏅 稀有牌型图鉴墙 (${unlockedCnt}/${HAND_CODEX.length})` }
      ];
      tabs.forEach((tb, i) => {
        const tx = mx + 22 + i * 342;
        const ty = my + 52;
        const active = shopTab === tb.id;
        render.fillRR(ctx, tx, ty, 330, 34, 11, active ? '#f59e0b' : 'rgba(30, 41, 59, 0.92)', active ? '#fef08a' : 'rgba(255,255,255,0.16)', 1.2);
        ctx.textAlign = 'center';
        ctx.fillStyle = active ? '#0f172a' : '#e2e8f0';
        ctx.font = '800 12.5px sans-serif';
        ctx.fillText(tb.label, tx + 165, ty + 17.5);
        buttons.push({
          x: tx,
          y: ty,
          w: 330,
          h: 34,
          onTap: () => { audio.button(); shopTab = tb.id; }
        });
      });

      const bodyY = my + 98;

      if (shopTab === 'shop') {
        // 1. 牌桌主题（5款）
        ctx.textAlign = 'left';
        ctx.fillStyle = '#bae6fd';
        ctx.font = '800 13px sans-serif';
        ctx.fillText('🏡 包厢牌桌主题', mx + 24, bodyY + 10);

        const sw = 128;
        render.TABLE_SKINS.forEach((sk, idx) => {
          const sx = mx + 22 + idx * (sw + 9);
          const sy = bodyY + 24;
          const owned = sk.price === 0 || save.ownedSkins.includes(sk.id);
          const equipped = save.skin === sk.id;
          render.fillRR(ctx, sx, sy, sw, 82, 12, sk.bgInner, equipped ? '#fde047' : owned ? 'rgba(255,255,255,0.3)' : 'rgba(148,163,184,0.28)', equipped ? 2.2 : 1.1);
          ctx.textAlign = 'center';
          ctx.fillStyle = '#ffffff';
          ctx.font = '800 12px sans-serif';
          ctx.fillText(sk.name, sx + sw / 2, sy + 28);

          const tagBg = equipped ? '#fde047' : owned ? 'rgba(16, 185, 129, 0.35)' : 'rgba(15, 23, 42, 0.82)';
          render.fillRR(ctx, sx + 12, sy + 46, sw - 24, 26, 8, tagBg);
          ctx.fillStyle = equipped ? '#0f172a' : owned ? '#a7f3d0' : '#fde68a';
          ctx.font = '800 12px sans-serif';
          ctx.fillText(equipped ? '✅ 使用中' : owned ? '点击装备' : `🔒 ${sk.price}分`, sx + sw / 2, sy + 59.5);

          buttons.push({
            x: sx,
            y: sy,
            w: sw,
            h: 82,
            onTap: () => {
              if (owned) {
                save.skin = sk.id;
                audio.tileTap();
                persist();
              } else if (save.beans >= sk.price) {
                save.beans -= sk.price;
                save.ownedSkins.push(sk.id);
                save.skin = sk.id;
                audio.join();
                spawnBurst(sx + sw / 2, sy + 40, '#fde047', 16);
                persist();
                platform.showToast(`🎉 已解锁并装备【${sk.name}】！`);
              } else {
                audio.lose();
                platform.showToast(`积分不足（还差 ${sk.price - save.beans} 分），多赢几局就能免费换啦！`);
              }
            }
          });
        });

        // 2. 麻将牌背皮肤（6款）
        const tbY = bodyY + 122;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#bae6fd';
        ctx.font = '800 13px sans-serif';
        ctx.fillText('🀄 麻将牌背皮肤', mx + 24, tbY + 10);

        const tbW = 106;
        (render.TILE_BACK_SKINS || []).forEach((tb, idx) => {
          const sx = mx + 22 + idx * (tbW + 8);
          const sy = tbY + 24;
          const owned = tb.price === 0 || save.ownedTileBacks.includes(tb.id);
          const equipped = save.tileBack === tb.id;
          render.fillRR(ctx, sx, sy, tbW, 82, 12, 'rgba(30, 41, 59, 0.92)', equipped ? '#fde047' : 'rgba(255,255,255,0.2)', equipped ? 2 : 1);
          const previewCol = tb.tileBack || (render.TABLE_SKINS.find((s) => s.id === save.skin) || render.TABLE_SKINS[0]).tileBack;
          render.drawTileBack(ctx, sx + tbW / 2 - 11, sy + 7, 22, 30, previewCol);
          ctx.textAlign = 'center';
          ctx.fillStyle = '#ffffff';
          ctx.font = '800 12px sans-serif';
          ctx.fillText(tb.name, sx + tbW / 2, sy + 49);
          ctx.fillStyle = equipped ? '#fde047' : owned ? '#6ee7b7' : '#fbbf24';
          ctx.font = '800 11.5px sans-serif';
          ctx.fillText(equipped ? '✅使用中' : owned ? '点击装备' : `🔒${tb.price}分`, sx + tbW / 2, sy + 68);

          buttons.push({
            x: sx,
            y: sy,
            w: tbW,
            h: 82,
            onTap: () => {
              if (owned) {
                save.tileBack = tb.id;
                audio.tileTap();
                persist();
              } else if (save.beans >= tb.price) {
                save.beans -= tb.price;
                save.ownedTileBacks.push(tb.id);
                save.tileBack = tb.id;
                audio.join();
                spawnBurst(sx + tbW / 2, sy + 40, '#38bdf8', 16);
                persist();
                platform.showToast(`🎉 已解锁并装备牌背【${tb.name}】！`);
              } else {
                audio.lose();
                platform.showToast(`积分不足（还差 ${tb.price - save.beans} 分）`);
              }
            }
          });
        });

        // 3. 胡牌全屏特效（4款）
        const fxY = tbY + 122;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#bae6fd';
        ctx.font = '800 13px sans-serif';
        ctx.fillText('🎆 胡牌全屏特效', mx + 24, fxY + 10);

        const fxW = 162;
        (render.WIN_FX_STYLES || []).forEach((fx, idx) => {
          const sx = mx + 22 + idx * (fxW + 10);
          const sy = fxY + 24;
          const owned = fx.price === 0 || save.ownedWinFx.includes(fx.id);
          const equipped = save.winFx === fx.id;
          render.fillRR(ctx, sx, sy, fxW, 74, 12, 'rgba(30, 41, 59, 0.92)', equipped ? '#fde047' : 'rgba(255,255,255,0.18)', equipped ? 2 : 1);
          ctx.textAlign = 'center';
          ctx.fillStyle = '#fde68a';
          ctx.font = '800 13.5px sans-serif';
          ctx.fillText(fx.name, sx + fxW / 2, sy + 18);
          ctx.fillStyle = '#cbd5e1';
          ctx.font = '600 11px sans-serif';
          ctx.fillText(fx.desc, sx + fxW / 2, sy + 37);
          ctx.fillStyle = equipped ? '#fde047' : owned ? '#6ee7b7' : '#fbbf24';
          ctx.font = '800 12px sans-serif';
          ctx.fillText(equipped ? '✅ 使用中' : owned ? '点击装备' : `🔒 ${fx.price}分兑换`, sx + fxW / 2, sy + 57);

          buttons.push({
            x: sx,
            y: sy,
            w: fxW,
            h: 74,
            onTap: () => {
              if (owned) {
                save.winFx = fx.id;
                audio.tileTap();
                persist();
              } else if (save.beans >= fx.price) {
                save.beans -= fx.price;
                save.ownedWinFx.push(fx.id);
                save.winFx = fx.id;
                audio.join();
                spawnBurst(sx + fxW / 2, sy + 36, '#f472b6', 18);
                persist();
                platform.showToast(`🎉 已解锁胡牌特效【${fx.name}】！`);
              } else {
                audio.lose();
                platform.showToast(`积分不足（还差 ${fx.price - save.beans} 分）`);
              }
            }
          });
        });
      } else {
        // 稀有牌型图鉴墙（4列 × 2行 = 8张大牌成就卡）
        const cols = 4;
        const cw = 160;
        const ch = 148;
        const gapX = 12;
        const gapY = 14;
        HAND_CODEX.forEach((cd, idx) => {
          const r = Math.floor(idx / cols);
          const c = idx % cols;
          const cx = mx + 22 + c * (cw + gapX);
          const cy = bodyY + 12 + r * (ch + gapY);
          const cnt = save.codex[cd.id] || 0;
          const unlocked = cnt > 0;
          render.fillRR(
            ctx,
            cx,
            cy,
            cw,
            ch,
            14,
            unlocked ? 'rgba(245, 158, 11, 0.16)' : 'rgba(30, 41, 59, 0.72)',
            unlocked ? '#fde047' : 'rgba(148, 163, 184, 0.25)',
            unlocked ? 1.8 : 1
          );
          ctx.textAlign = 'center';
          ctx.font = '32px sans-serif';
          ctx.fillText(unlocked ? cd.icon : '🔒', cx + cw / 2, cy + 36);
          ctx.fillStyle = unlocked ? '#fde68a' : '#cbd5e1';
          ctx.font = '800 14.5px sans-serif';
          ctx.fillText(cd.name, cx + cw / 2, cy + 72);
          ctx.fillStyle = '#e2e8f0';
          ctx.font = '600 11.5px sans-serif';
          ctx.fillText(cd.desc.slice(0, 12), cx + cw / 2, cy + 94);

          render.fillRR(
            ctx,
            cx + 12,
            cy + 111,
            cw - 24,
            26,
            8,
            unlocked ? 'rgba(16, 185, 129, 0.32)' : 'rgba(15, 23, 42, 0.85)'
          );
          ctx.fillStyle = unlocked ? '#6ee7b7' : '#fde047';
          ctx.font = '800 12px sans-serif';
          ctx.fillText(unlocked ? `✅ 已胡 ${cnt} 次` : `首胡奖励 +${cd.reward}分`, cx + cw / 2, cy + 124.5);
        });
      }
    }

    /**
     * 完整游戏内好友中心（3大页签）：
     * 1. 游戏好友：在线状态 + 实时局内邀约弹窗 + 局中AI席位热接管
     * 2. 微信同玩好友：官方开放数据域（Open Data Context）直接渲染微信好友头像与战绩
     * 3. 添加 / 申请：搜6位ID或昵称加好友 + 同桌加好友 + 审批好友申请
     * 顶部同时展示本人名片：支持游客免登录试玩、一键微信登录、随时修改昵称与复制游戏ID
     */
    function drawFriendsModal() {
      ctx.fillStyle = 'rgba(5, 10, 20, 0.78)';
      ctx.fillRect(0, 0, W, H);

      const mw = 700;
      const mh = 456;
      const mx = (W - mw) / 2;
      const my = (H - mh) / 2;
      render.drawPanelFrame(ctx, mx, my, mw, mh, 22, { accent: '#34d399', headerH: 44 });

      buttons.push({ x: 0, y: 0, w: W, h: H, onTap: () => { audio.button(); showFriendsModal = false; } });
      buttons.push({ x: mx, y: my, w: mw, h: mh, onTap: () => {} });

      const inMatch = Boolean(round && (screen === 'playing' || screen === 'round_end'));

      // 顶部标题 + 关闭按钮
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fde68a';
      ctx.font = '800 17px sans-serif';
      ctx.fillText(inMatch ? '👥 局内好友与邀约' : '👥 好友中心 · 微信联机', mx + 22, my + 26);

      render.fillRR(ctx, mx + mw - 72, my + 12, 52, 26, 9, '#475569');
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 11.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('关闭', mx + mw - 46, my + 25.5);
      buttons.push({
        x: mx + mw - 72,
        y: my + 12,
        w: 52,
        h: 26,
        onTap: () => { audio.button(); showFriendsModal = false; }
      });

      // 我的名片条（头像 + 昵称 + 6位ID + 复制ID + 改昵称 + 微信登录）
      const profY = my + 46;
      const profH = 48;
      render.fillRR(ctx, mx + 20, profY, mw - 40, profH, 12, 'rgba(30, 41, 59, 0.92)', 'rgba(255,255,255,0.16)', 1);
      drawCircularAvatar(mx + 46, profY + profH / 2, 16, save.profile.avatar, save.profile.avatarUrl);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 13px sans-serif';
      ctx.fillText(save.profile.name, mx + 70, profY + 17);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 10.5px sans-serif';
      ctx.fillText(
        `游戏ID: ${save.profile.shortId}   ·   ${save.profile.wxLoggedIn ? '✅ 微信已登录' : '👤 游客模式（可随时绑定微信）'}`,
        mx + 70,
        profY + 34
      );

      // 右侧操作：复制ID / 改昵称 / 微信登录
      const copyIdX = mx + mw - 278;
      render.fillRR(ctx, copyIdX, profY + 10, 74, 28, 8, 'rgba(51, 65, 85, 0.95)', 'rgba(255,255,255,0.2)', 1);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 10.5px sans-serif';
      ctx.fillText('📋复制ID', copyIdX + 37, profY + 24.5);
      buttons.push({
        x: copyIdX,
        y: profY + 10,
        w: 74,
        h: 28,
        onTap: () => {
          audio.button();
          platform.copyText(save.profile.shortId, () => {
            platform.showToast(`📋 已复制我的游戏ID: ${save.profile.shortId}`);
          });
        }
      });

      const nickBtnX = copyIdX + 80;
      render.fillRR(ctx, nickBtnX, profY + 10, 74, 28, 8, 'rgba(56, 189, 248, 0.24)', '#38bdf8', 1);
      ctx.fillStyle = '#bae6fd';
      ctx.font = '700 10.5px sans-serif';
      ctx.fillText('✏️改昵称', nickBtnX + 37, profY + 24.5);
      buttons.push({ x: nickBtnX, y: profY + 10, w: 74, h: 28, onTap: promptEditNickname });

      const wxBtnX = nickBtnX + 80;
      const wxBtnW = 92;
      if (save.profile.wxLoggedIn) {
        render.fillRR(ctx, wxBtnX, profY + 10, wxBtnW, 28, 8, 'rgba(16, 185, 129, 0.24)', '#34d399', 1);
        ctx.fillStyle = '#6ee7b7';
        ctx.font = '700 10.5px sans-serif';
        ctx.fillText('✅ 微信已登', wxBtnX + wxBtnW / 2, profY + 24.5);
      } else {
        render.fillRR(ctx, wxBtnX, profY + 10, wxBtnW, 28, 8, '#07c160', '#bbf7d0', 1.1);
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 11px sans-serif';
        ctx.fillText('微信一键登录', wxBtnX + wxBtnW / 2, profY + 24.5);
        wxLoginRect = { x: wxBtnX, y: profY + 10, w: wxBtnW, h: 28 };
        buttons.push({ x: wxBtnX, y: profY + 10, w: wxBtnW, h: 28, onTap: triggerBrowserOrFallbackWxLogin });
      }

      // 3大页签切换栏
      const tabY = profY + profH + 10;
      const tabDefs = [
        { id: 'game', label: `👥 游戏好友 (${save.friends.length})` },
        { id: 'wechat', label: '💬 微信同玩好友' },
        { id: 'add', label: friendRequests.length > 0 ? `➕ 添加/申请 (${friendRequests.length})` : '➕ 添加/申请' }
      ];
      const tabW = 212;
      tabDefs.forEach((td, i) => {
        const tx = mx + 20 + i * (tabW + 12);
        const active = friendsTab === td.id;
        render.fillRR(
          ctx,
          tx,
          tabY,
          tabW,
          32,
          10,
          active ? '#10b981' : 'rgba(30, 41, 59, 0.9)',
          active ? '#a7f3d0' : 'rgba(255,255,255,0.16)',
          1.2
        );
        ctx.textAlign = 'center';
        ctx.fillStyle = active ? '#0f172a' : '#e2e8f0';
        ctx.font = '800 12px sans-serif';
        ctx.fillText(td.label, tx + tabW / 2, tabY + 16.5);
        if (td.id === 'add' && friendRequests.length > 0) {
          ctx.fillStyle = '#ef4444';
          ctx.beginPath();
          ctx.arc(tx + tabW - 10, tabY + 8, 5, 0, Math.PI * 2);
          ctx.fill();
        }
        buttons.push({
          x: tx,
          y: tabY,
          w: tabW,
          h: 32,
          onTap: () => {
            audio.button();
            friendsTab = td.id;
            if (td.id === 'wechat') initWxOpenDataFriends(true);
            else refreshSocialData();
          }
        });
      });

      const bodyY = tabY + 42;
      const bodyBottom = my + mh - 16;

      // ==================== 页签 1：游戏好友 + 局内邀约 ====================
      if (friendsTab === 'game') {
        const roomCode = (inviteRoom && inviteRoom.code) || (round && round.roomCode) || '';
        const stripH = inMatch ? 88 : 44;
        render.fillRR(ctx, mx + 20, bodyY, mw - 40, stripH, 12, 'rgba(30, 41, 59, 0.84)', 'rgba(52, 211, 153, 0.35)', 1);

        // 顶部快捷房间按钮
        const quickBtns = [
          {
            label: inMatch ? `📤 微信邀好友 (#${roomCode || '生成'})` : '📤 微信开房邀好友',
            w: 196,
            bg: '#07c160',
            fg: '#ffffff',
            onTap: () => {
              if (inMatch) ensureLiveInviteRoomForCurrentMatch();
              else if (!inviteRoom) openRoomLobby({ mode: 'quad' });
              triggerWeChatInvite();
            }
          },
          {
            label: '📋 复制房号',
            w: 100,
            bg: 'rgba(51, 65, 85, 0.95)',
            fg: '#f8fafc',
            onTap: () => {
              audio.button();
              const rm = inviteRoom || (inMatch ? ensureLiveInviteRoomForCurrentMatch() : null);
              if (rm && rm.code) {
                platform.copyText(rm.code, () => {
                  platform.showToast(`📋 已复制房号 ${rm.code}`);
                });
              } else {
                openRoomLobby({ mode: 'quad' });
                showFriendsModal = false;
              }
            }
          },
          {
            label: '🔑 输房号进房',
            w: 112,
            bg: '#38bdf8',
            fg: '#0f172a',
            onTap: () => {
              audio.button();
              platform.promptText('输入好友的 6 位房间号', '例如 842916', (val) => {
                const cleaned = String(val || '').replace(/[^0-9A-Za-z]/g, '').slice(0, 8);
                if (!cleaned) return;
                showFriendsModal = false;
                audio.join();
                openRoomLobby({ mode: mode || 'quad', code: cleaned, isHost: false, toast: `🔍 正在加入房间 #${cleaned}...` });
              }, '加入');
            }
          },
          {
            label: '🔄 刷新状态',
            w: 88,
            bg: 'rgba(51, 65, 85, 0.9)',
            fg: '#bae6fd',
            onTap: () => { audio.button(); refreshSocialData(); platform.showToast('🔄 正在刷新好友在线状态...'); }
          }
        ];
        let qx = mx + 30;
        quickBtns.forEach((b) => {
          render.fillRR(ctx, qx, bodyY + 7, b.w, 30, 9, b.bg, 'rgba(255,255,255,0.2)', 1);
          ctx.textAlign = 'center';
          ctx.fillStyle = b.fg;
          ctx.font = '700 11px sans-serif';
          ctx.fillText(b.label, qx + b.w / 2, bodyY + 22.5);
          buttons.push({ x: qx, y: bodyY + 7, w: b.w, h: 30, onTap: b.onTap });
          qx += b.w + 8;
        });

        // 局内席位条（显示 AI 席位可邀请好友热接管）
        if (inMatch && round && Array.isArray(round.seats)) {
          const sy = bodyY + 44;
          const sc = round.seats.length;
          const sw = Math.floor((mw - 60 - (sc - 1) * 8) / sc);
          round.seats.forEach((s, i) => {
            const sx = mx + 30 + i * (sw + 8);
            render.fillRR(
              ctx,
              sx,
              sy,
              sw,
              36,
              9,
              s.isHuman ? 'rgba(16, 185, 129, 0.2)' : 'rgba(15, 23, 42, 0.72)',
              s.isHuman ? '#34d399' : 'rgba(251, 191, 36, 0.42)',
              1
            );
            ctx.textAlign = 'center';
            ctx.fillStyle = '#f8fafc';
            ctx.font = '700 11px sans-serif';
            ctx.fillText(`${s.avatar} ${s.name}`, sx + sw / 2, sy + 12);
            ctx.fillStyle = s.isHuman ? '#6ee7b7' : '#fde68a';
            ctx.font = '600 9.5px sans-serif';
            ctx.fillText(s.isHuman ? '真人席位' : '🤖AI·点此邀友', sx + sw / 2, sy + 27);
            if (!s.isHuman) {
              buttons.push({
                x: sx,
                y: sy,
                w: sw,
                h: 36,
                onTap: () => { ensureLiveInviteRoomForCurrentMatch(); triggerWeChatInvite(); }
              });
            }
          });
        }

        // 游戏好友列表
        const listTop = bodyY + stripH + 10;
        if (!save.friends || save.friends.length === 0) {
          render.fillRR(ctx, mx + 20, listTop, mw - 40, bodyBottom - listTop, 14, 'rgba(30, 41, 59, 0.5)', 'rgba(148,163,184,0.22)', 1);
          ctx.textAlign = 'center';
          ctx.fillStyle = '#cbd5e1';
          ctx.font = '700 13px sans-serif';
          ctx.fillText('还没有游戏好友～', W / 2, (listTop + bodyBottom) / 2 - 12);
          ctx.fillStyle = '#94a3b8';
          ctx.font = '500 11.5px sans-serif';
          ctx.fillText('点击上方「➕ 添加/申请」搜 6 位 ID 加好友，或点「💬 微信同玩好友」查看微信好友！', W / 2, (listTop + bodyBottom) / 2 + 14);
        } else {
          const colW = Math.floor((mw - 50) / 2);
          const rowH = 48;
          const maxRows = Math.max(1, Math.floor((bodyBottom - listTop + 8) / (rowH + 8)));
          save.friends.slice(0, maxRows * 2).forEach((f, idx) => {
            const r = Math.floor(idx / 2);
            const c = idx % 2;
            const fx = mx + 20 + c * (colW + 10);
            const fy = listTop + r * (rowH + 8);
            const isOnline = f.onlineState === 'online' || f.onlineState === 'playing';
            render.fillRR(
              ctx,
              fx,
              fy,
              colW,
              rowH,
              11,
              'rgba(30, 41, 59, 0.92)',
              isOnline ? 'rgba(52, 211, 153, 0.45)' : 'rgba(255,255,255,0.14)',
              1.1
            );
            drawCircularAvatar(fx + 24, fy + rowH / 2, 15, f.avatar, f.avatarUrl);

            ctx.textAlign = 'left';
            ctx.fillStyle = '#f8fafc';
            ctx.font = '700 12.5px sans-serif';
            ctx.fillText(String(f.name || '牌友').slice(0, 7), fx + 46, fy + 16);

            const stText = f.onlineState === 'playing'
              ? '🀄对局中'
              : f.onlineState === 'online'
                ? '🟢在线'
                : '⚪离线';
            ctx.fillStyle = f.onlineState === 'online' ? '#4ade80' : f.onlineState === 'playing' ? '#fde047' : '#94a3b8';
            ctx.font = '600 10px sans-serif';
            ctx.fillText(`${stText}${f.shortId ? ` · ID:${f.shortId}` : ''}`, fx + 46, fy + 34);

            // 邀请入局按钮（在线云好友直接发送游戏内实时弹窗邀约；离线好友自动走微信转发！）
            const invW = 76;
            const invX = fx + colW - invW - 30;
            render.fillRR(ctx, invX, fy + 10, invW, 28, 8, isOnline ? '#10b981' : '#07c160', '#bbf7d0', 1);
            ctx.textAlign = 'center';
            ctx.fillStyle = isOnline ? '#0f172a' : '#ffffff';
            ctx.font = '800 10.5px sans-serif';
            ctx.fillText(isOnline ? '⚡直邀进桌' : '📨微信邀', invX + invW / 2, fy + 24.5);
            buttons.push({
              x: invX,
              y: fy + 10,
              w: invW,
              h: 28,
              onTap: () => {
                audio.button();
                const rm = inMatch ? ensureLiveInviteRoomForCurrentMatch() : (inviteRoom || (openRoomLobby({ mode: 'quad' }), inviteRoom));
                const canPushDirect = Boolean(isOnline && cloud && cloud.isAvailable() && f.id && !String(f.id).startsWith('manual_') && rm && rm.code);
                if (canPushDirect) {
                  cloud.sendGameInvite(f.id, {
                    code: rm.code,
                    docId: rm.docId || '',
                    mode: rm.mode || mode || 'quad',
                    ruleset: save.ruleset,
                    rounds: match ? match.totalRounds : save.matchRounds
                  }).then((r) => {
                    platform.showToast(r && r.ok ? `⚡ 已向在线好友 ${f.name} 发送实时进桌邀请！` : '已转为微信转发邀请');
                  });
                  if (round && screen === 'playing') {
                    round.bannerText = `⚡ 已向在线好友 ${f.name} 发送实时入局邀请（房号 #${rm.code}）！`;
                    round.bannerTimer = 3.2;
                  }
                } else {
                  triggerWeChatInvite(f.name);
                }
              }
            });

            // 删除好友按钮
            const delX = fx + colW - 24;
            render.fillRR(ctx, delX, fy + 13, 18, 22, 6, 'rgba(71, 85, 105, 0.85)');
            ctx.fillStyle = '#cbd5e1';
            ctx.font = '700 9.5px sans-serif';
            ctx.fillText('✕', delX + 9, fy + 24.5);
            buttons.push({
              x: delX,
              y: fy + 13,
              w: 18,
              h: 22,
              onTap: () => {
                audio.button();
                save.friends = save.friends.filter((item) => item.id !== f.id);
                persist();
                if (cloud && typeof cloud.removeCloudFriend === 'function') cloud.removeCloudFriend(f.id);
              }
            });
          });
        }
      }

      // ==================== 页签 2：微信同玩好友（开放数据域 Open Data Context） ====================
      else if (friendsTab === 'wechat') {
        const boxX = mx + 24;
        const boxY = bodyY;
        const boxW = mw - 48;
        const boxH = 224;
        render.fillRR(ctx, boxX, boxY, boxW, boxH, 14, 'rgba(15, 23, 42, 0.72)', 'rgba(56, 189, 248, 0.35)', 1.2);

        const sharedCanvas = typeof platform.getSharedCanvas === 'function' ? platform.getSharedCanvas() : null;
        if (sharedCanvas) {
          try {
            ctx.drawImage(sharedCanvas, boxX + 10, boxY + 6, boxW - 20, boxH - 12);
          } catch (_) {}
        } else {
          ctx.textAlign = 'center';
          ctx.fillStyle = '#bae6fd';
          ctx.font = '700 14px sans-serif';
          ctx.fillText('💬 微信同玩好友列表（微信小游戏开放数据域）', W / 2, boxY + 78);
          ctx.fillStyle = '#cbd5e1';
          ctx.font = '500 12px sans-serif';
          ctx.fillText('在微信小游戏内会自动展示所有玩过《饭饭碰碰屋》的微信好友真实头像、昵称与积分排行！', W / 2, boxY + 112);
          ctx.fillStyle = '#94a3b8';
          ctx.font = '500 11px sans-serif';
          ctx.fillText('（受微信隐私规则限制，未玩过本游戏的微信好友需先通过下方微信转发邀请进房）', W / 2, boxY + 140);
        }

        // 底部翻页 + 刷新 + 邀请更多微信好友
        const ctrlY = boxY + boxH + 12;
        const wxCtrlBtns = [
          {
            label: '◀ 上一页',
            w: 92,
            bg: 'rgba(51, 65, 85, 0.92)',
            fg: '#f8fafc',
            onTap: () => { audio.button(); platform.postOpenDataMessage({ type: 'page_delta', delta: -1 }); }
          },
          {
            label: '🔄 刷新好友',
            w: 102,
            bg: 'rgba(56, 189, 248, 0.25)',
            fg: '#bae6fd',
            onTap: () => { audio.button(); initWxOpenDataFriends(true); }
          },
          {
            label: '下一页 ▶',
            w: 92,
            bg: 'rgba(51, 65, 85, 0.92)',
            fg: '#f8fafc',
            onTap: () => { audio.button(); platform.postOpenDataMessage({ type: 'page_delta', delta: 1 }); }
          },
          {
            label: '📤 邀请更多微信好友来玩',
            w: 210,
            bg: '#07c160',
            fg: '#ffffff',
            onTap: () => {
              if (inMatch) ensureLiveInviteRoomForCurrentMatch();
              else if (!inviteRoom) openRoomLobby({ mode: 'quad' });
              triggerWeChatInvite();
            }
          }
        ];
        const totalCW = wxCtrlBtns.reduce((a, b) => a + b.w, 0) + (wxCtrlBtns.length - 1) * 10;
        let cx = W / 2 - totalCW / 2;
        wxCtrlBtns.forEach((b) => {
          render.fillRR(ctx, cx, ctrlY, b.w, 34, 10, b.bg, 'rgba(255,255,255,0.2)', 1);
          ctx.textAlign = 'center';
          ctx.fillStyle = b.fg;
          ctx.font = '700 11.5px sans-serif';
          ctx.fillText(b.label, cx + b.w / 2, ctrlY + 17.5);
          buttons.push({ x: cx, y: ctrlY, w: b.w, h: 34, onTap: b.onTap });
          cx += b.w + 10;
        });
      }

      // ==================== 页签 3：游戏内搜索加好友 + 审批好友申请 ====================
      else {
        // 搜索加好友操作条
        render.fillRR(ctx, mx + 20, bodyY, mw - 40, 44, 12, 'rgba(30, 41, 59, 0.9)', 'rgba(56, 189, 248, 0.4)', 1.1);
        const searchBtnW = 228;
        render.fillRR(ctx, mx + 30, bodyY + 7, searchBtnW, 30, 9, '#38bdf8', '#bae6fd', 1);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#0f172a';
        ctx.font = '800 11.5px sans-serif';
        ctx.fillText('🔍 搜 6 位游戏 ID / 昵称加好友', mx + 30 + searchBtnW / 2, bodyY + 22.5);
        buttons.push({
          x: mx + 30,
          y: bodyY + 7,
          w: searchBtnW,
          h: 30,
          onTap: () => {
            audio.button();
            platform.promptText('输入好友的 6 位游戏ID 或 昵称', '例如 583920 或 小明', (val) => {
              const q = String(val || '').trim();
              if (!q) return;
              if (cloud && cloud.isAvailable()) {
                playerSearchStatus = `🔍 正在搜索「${q}」...`;
                cloud.searchPlayers(q).then((res) => {
                  if (res && res.ok) {
                    playerSearchResults = res.list || [];
                    playerSearchStatus = playerSearchResults.length > 0
                      ? `找到 ${playerSearchResults.length} 位玩家，点击右侧发送好友申请`
                      : `未找到「${q}」，请核对 6 位游戏 ID 或让对方先登录游戏`;
                  } else {
                    playerSearchResults = [];
                    playerSearchStatus = (res && res.reason) || '搜索失败';
                  }
                });
              } else {
                // 离线本地体验模式：支持模拟搜索并直接收藏为牌友
                playerSearchResults = [{
                  id: `manual_${Date.now()}`,
                  shortId: /^\d{6}$/.test(q) ? q : String(100000 + Math.floor(Math.random() * 900000)),
                  name: q.slice(0, 8),
                  avatar: '🐼',
                  avatarUrl: '',
                  onlineState: 'offline'
                }];
                playerSearchStatus = '当前为本地模式，可直接添加至牌友录（微信云端开启后支持实时跨设备互加）';
              }
            }, '搜索');
          }
        });

        ctx.textAlign = 'left';
        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 10.5px sans-serif';
        ctx.fillText(
          playerSearchStatus || `我的ID: ${save.profile.shortId}（发给好友即可搜索添加）`,
          mx + 270,
          bodyY + 22.5
        );

        let curY = bodyY + 54;

        // 展示搜索结果（最多 2 条）
        if (playerSearchResults.length > 0) {
          const colW = Math.floor((mw - 50) / 2);
          playerSearchResults.slice(0, 2).forEach((p, i) => {
            const px = mx + 20 + i * (colW + 10);
            const alreadyFriend = (save.friends || []).some((f) => f.id === p.id || (p.shortId && f.shortId === p.shortId));
            render.fillRR(ctx, px, curY, colW, 44, 10, 'rgba(30, 41, 59, 0.94)', '#38bdf8', 1.1);
            drawCircularAvatar(px + 22, curY + 22, 14, p.avatar, p.avatarUrl);
            ctx.textAlign = 'left';
            ctx.fillStyle = '#f8fafc';
            ctx.font = '700 12px sans-serif';
            ctx.fillText(p.name, px + 44, curY + 15);
            ctx.fillStyle = '#94a3b8';
            ctx.font = '600 10px sans-serif';
            ctx.fillText(`ID:${p.shortId}`, px + 44, curY + 31);

            const abX = px + colW - 82;
            render.fillRR(ctx, abX, curY + 9, 72, 26, 8, alreadyFriend ? '#475569' : '#10b981');
            ctx.textAlign = 'center';
            ctx.fillStyle = alreadyFriend ? '#cbd5e1' : '#0f172a';
            ctx.font = '800 10.5px sans-serif';
            ctx.fillText(alreadyFriend ? '已是好友' : '➕ 加好友', abX + 36, curY + 22.5);
            if (!alreadyFriend) {
              buttons.push({
                x: abX,
                y: curY + 9,
                w: 72,
                h: 26,
                onTap: () => {
                  audio.button();
                  if (cloud && cloud.isAvailable() && !String(p.id).startsWith('manual_')) {
                    cloud.sendFriendRequest(p.id).then((r) => {
                      platform.showToast(r && r.ok ? `✅ 已向 ${p.name} 发送好友申请！` : '发送失败，请重试');
                    });
                    playerSearchStatus = `✅ 已向 ${p.name} 发送申请，对方同意后将自动双向成为好友！`;
                  } else {
                    upsertFriend(p);
                    platform.showToast(`✅ 已添加好友 ${p.name}`);
                    playerSearchResults = [];
                    playerSearchStatus = `✅ 已添加 ${p.name} 到游戏好友列表！`;
                  }
                }
              });
            }
          });
          curY += 54;
        }

        // 收到的好友申请列表
        ctx.textAlign = 'left';
        ctx.fillStyle = '#fde68a';
        ctx.font = '800 12.5px sans-serif';
        ctx.fillText(`📬 收到的好友申请 (${friendRequests.length})`, mx + 22, curY + 10);
        curY += 24;

        if (friendRequests.length === 0) {
          render.fillRR(ctx, mx + 20, curY, mw - 40, Math.max(66, bodyBottom - curY), 12, 'rgba(30, 41, 59, 0.5)', 'rgba(148,163,184,0.2)', 1);
          ctx.textAlign = 'center';
          ctx.fillStyle = '#94a3b8';
          ctx.font = '600 12px sans-serif';
          ctx.fillText('暂无待处理的好友申请', W / 2, curY + Math.max(66, bodyBottom - curY) / 2 - 8);
          ctx.font = '500 11px sans-serif';
          ctx.fillText('把你的 6 位游戏 ID 发给好友，或对局中点击真人头像即可直接互加好友！', W / 2, curY + Math.max(66, bodyBottom - curY) / 2 + 14);
        } else {
          friendRequests.slice(0, 3).forEach((req, idx) => {
            const ry = curY + idx * 50;
            if (ry + 44 > bodyBottom + 4) return;
            render.fillRR(ctx, mx + 20, ry, mw - 40, 44, 10, 'rgba(30, 41, 59, 0.94)', '#fbbf24', 1.1);
            drawCircularAvatar(mx + 44, ry + 22, 14, req.avatar, req.avatarUrl);
            ctx.textAlign = 'left';
            ctx.fillStyle = '#f8fafc';
            ctx.font = '700 12.5px sans-serif';
            ctx.fillText(`${req.name} 请求加你为游戏好友`, mx + 66, ry + 15);
            ctx.fillStyle = '#94a3b8';
            ctx.font = '600 10px sans-serif';
            ctx.fillText(`ID: ${req.shortId}`, mx + 66, ry + 31);

            const okX = mx + mw - 170;
            render.fillRR(ctx, okX, ry + 9, 72, 26, 8, '#10b981');
            ctx.textAlign = 'center';
            ctx.fillStyle = '#0f172a';
            ctx.font = '800 11px sans-serif';
            ctx.fillText('✅ 同意', okX + 36, ry + 22.5);
            buttons.push({
              x: okX,
              y: ry + 9,
              w: 72,
              h: 26,
              onTap: () => {
                audio.join();
                if (cloud && typeof cloud.acceptFriendRequest === 'function') {
                  cloud.acceptFriendRequest(req.fromId);
                }
                upsertFriend({ id: req.fromId, shortId: req.shortId, name: req.name, avatar: req.avatar, avatarUrl: req.avatarUrl });
                friendRequests = friendRequests.filter((item) => item.fromId !== req.fromId);
                platform.showToast(`🎉 已与 ${req.name} 成为游戏好友！`);
              }
            });

            const noX = mx + mw - 90;
            render.fillRR(ctx, noX, ry + 9, 58, 26, 8, 'rgba(71, 85, 105, 0.9)');
            ctx.fillStyle = '#e2e8f0';
            ctx.font = '700 11px sans-serif';
            ctx.fillText('忽略', noX + 29, ry + 22.5);
            buttons.push({
              x: noX,
              y: ry + 9,
              w: 58,
              h: 26,
              onTap: () => {
                audio.button();
                friendRequests = friendRequests.filter((item) => item.fromId !== req.fromId);
              }
            });
          });
        }
      }
    }

    function drawRoundEndModal(skin) {
      ctx.fillStyle = 'rgba(5, 10, 20, 0.78)';
      ctx.fillRect(0, 0, W, H);

      const res = round.winResult;
      const curR = match ? match.currentRound : 1;
      const totR = match ? match.totalRounds : 1;
      const isLastRound = curR >= totR;

      const mw = 720;
      const mh = 396;
      const mx = (W - mw) / 2;
      const my = (H - mh) / 2;
      render.drawPanelFrame(ctx, mx, my, mw, mh, 22, { accent: '#fde047', headerH: 50 });

      // 左上角局数与场次进度标签
      const tierBadge = (round.stakeMult || 1) > 1 ? `·${round.stakeMult}倍` : '';
      render.fillRR(ctx, mx + 16, my + 14, 140, 28, 9, 'rgba(56, 189, 248, 0.22)', '#38bdf8', 1.1);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#7dd3fc';
      ctx.font = '800 12.5px sans-serif';
      ctx.fillText(`第${curR}/${totR}局${tierBadge}`, mx + 86, my + 28.5);

      if (res.isDraw) {
        ctx.fillStyle = '#fde68a';
        ctx.font = '800 25px sans-serif';
        ctx.fillText('🍵 荒庄流局 · 庄家连庄', W / 2, my + 66);
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '600 14px sans-serif';
        ctx.fillText(res.drawReason || '牌墙摸空，和气收场！', W / 2, my + 114);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 13px sans-serif';
        ctx.fillText('本局无胡牌输赢（若有明暗杠已按实时杠分计入）', W / 2, my + 152);
      } else {
        const w = res.seat;
        ctx.fillStyle = w.isHuman ? '#fde047' : '#fda4af';
        ctx.font = '800 21px sans-serif';
        ctx.fillText(`${w.avatar} ${w.name}${w.isDealer ? '(庄)' : ''} 胡牌啦！(${res.fan}番 · ${res.mult}倍)`, W / 2, my + 32);

        ctx.fillStyle = '#bae6fd';
        ctx.font = '700 12px sans-serif';
        const tagLine = res.tags.join(' · ');
        ctx.fillText(tagLine.length > 60 ? `${tagLine.slice(0, 60)}…` : tagLine, W / 2, my + 58);

        const meldTileCount = res.melds.reduce((acc, m) => acc + ((m.tiles && m.tiles.length) || m.count || 3), 0);
        const totalTiles = res.hand.length + meldTileCount;
        const tw = Math.min(40, Math.floor((mw - 56) / Math.max(1, totalTiles)) - 2);
        const th = Math.round(tw * 1.4);
        let sx = W / 2 - (totalTiles * (tw + 2) + res.melds.length * 6) / 2;
        res.melds.forEach((m) => {
          const tiles = (m.tiles && m.tiles.length > 0) ? m.tiles : new Array(m.count || 3).fill(m.tile);
          tiles.forEach((tid) => {
            render.drawTile(ctx, tid, sx, my + 76, tw, th, {
              small: true,
              jiQiangBadge: getJiQiangBadge(tid),
              lipColor: skin.tileLip
            });
            sx += tw + 2;
          });
          sx += 6;
        });
        res.hand.forEach((tid) => {
          render.drawTile(ctx, tid, sx, my + 76, tw, th, {
            isWild: round.wildId >= 0 && tid === round.wildId,
            jiQiangBadge: getJiQiangBadge(tid),
            small: true,
            lipColor: skin.tileLip,
            wildBadge: '混'
          });
          sx += tw + 2;
        });

        // 辽阳胡牌后翻宝牌展示（放大且不加角标遮挡）
        if (round.ruleset === 'liaoyang' && res.baoTile >= 0) {
          const baoY = my + 140;
          render.fillRR(ctx, W / 2 - 205, baoY, 410, 48, 12, 'rgba(30, 41, 59, 0.9)', '#f59e0b', 1.4);
          render.drawTile(ctx, res.baoTile, W / 2 - 192, baoY + 2, 32, 44, {
            isWild: true,
            showWildBadge: false,
            small: true,
            lipColor: skin.tileLip
          });
          ctx.textAlign = 'left';
          ctx.fillStyle = '#fde68a';
          ctx.font = '700 12.5px sans-serif';
          const baoDesc = res.isManBao
            ? `💎 满宝！翻宝【${mj.getTileName(res.baoTile)}】中${res.baoHits}张  宝分 +${res.baoCoins}`
            : res.baoHits > 0
              ? `✨ 翻宝【${mj.getTileName(res.baoTile)}】中${res.baoHits}张  宝分 +${res.baoCoins}`
              : `翻宝【${mj.getTileName(res.baoTile)}】未命中（0 宝分）`;
          ctx.fillText(baoDesc, W / 2 - 148, baoY + 24.5);
          ctx.textAlign = 'center';
        }

        ctx.fillStyle = '#fcd34d';
        ctx.font = '800 15px sans-serif';
        const coinLine = res.settlementNote
          ? `🎉 ${res.settlementNote}`
          : `🎉 ${w.name} 本局赢得 +${res.coins} 豆`;
        ctx.fillText(coinLine, W / 2, my + 210);
      }

      // 各玩家本局涨跌 & 逐家番数明细卡片栏
      const pCount = round.seats.length;
      const cardGap = 10;
      const cardW = Math.floor((mw - 48 - (pCount - 1) * cardGap) / pCount);
      const cardY = my + 232;
      round.seats.forEach((s, idx) => {
        const cx = mx + 24 + idx * (cardW + cardGap);
        const roundDelta = s.beans - (s.roundStartBeans !== undefined ? s.roundStartBeans : s.beans);
        const initB = (match && match.players[idx]) ? match.players[idx].initialBeans : s.roundStartBeans;
        const totalDelta = s.beans - (initB !== undefined ? initB : s.beans);
        const ld = (!res.isDraw && res.loserDetails) ? res.loserDetails[s.idx] : null;
        render.fillRR(
          ctx,
          cx,
          cardY,
          cardW,
          82,
          12,
          'rgba(30, 41, 59, 0.88)',
          roundDelta > 0 ? '#34d399' : roundDelta < 0 ? '#fb7185' : 'rgba(148,163,184,0.3)',
          1.2
        );
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 13.5px sans-serif';
        ctx.fillText(`${s.avatar} ${s.name}${s.isDealer ? '(庄)' : ''}`, cx + cardW / 2, cardY + 15);

        ctx.fillStyle = roundDelta > 0 ? '#4ade80' : roundDelta < 0 ? '#fda4af' : '#e2e8f0';
        ctx.font = '900 14.5px sans-serif';
        const rdStr = roundDelta > 0 ? `+${roundDelta}` : String(roundDelta);
        const fanLabel = ld ? ` (${ld.fan}番)` : (!res.isDraw && res.seat && res.seat.idx === s.idx ? ' 🏆' : '');
        ctx.fillText(`${rdStr}分${fanLabel}`, cx + cardW / 2, cardY + 35);

        if (ld && ld.tags && ld.tags.length > 0) {
          const detailTag = ld.tags.join('·');
          ctx.fillStyle = '#fde68a';
          ctx.font = '700 11px sans-serif';
          ctx.fillText(detailTag.length > 14 ? `${detailTag.slice(0, 13)}…` : detailTag, cx + cardW / 2, cardY + 54);
        }

        const tdStr = totalDelta > 0 ? `+${totalDelta}` : String(totalDelta);
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '700 11.5px sans-serif';
        ctx.fillText(`余${s.beans} (累计${tdStr})`, cx + cardW / 2, cardY + 71);
      });

      // 底部按钮：未打满局数显示【下一局】，打满固定局数引导进入【总结算账单】
      const by = my + 328;
      const endBtns = [
        {
          label: '🏠 返回大厅',
          w: 124,
          bg: 'rgba(51, 65, 85, 0.92)',
          stroke: '#94a3b8',
          fg: '#f8fafc',
          onTap: () => { audio.button(); screen = 'menu'; }
        }
      ];

      if (!isLastRound) {
        if (isCloudGuest()) {
          endBtns.push({
            label: `⏳ 等待房主开下一局 (${curR + 1}/${totR})`,
            w: 226,
            bg: 'rgba(51, 65, 85, 0.88)',
            stroke: '#94a3b8',
            fg: '#e2e8f0',
            onTap: () => { audio.button(); }
          });
        } else {
          endBtns.push({
            label: '📊 提前看总账',
            w: 138,
            bg: 'rgba(14, 165, 233, 0.25)',
            stroke: '#38bdf8',
            fg: '#bae6fd',
            onTap: () => { audio.button(); screen = 'match_end'; pushCloudSnapshot(); }
          });
          endBtns.push({
            label: `▶ 下一局 (${curR + 1}/${totR})`,
            w: 176,
            bg: '#f59e0b',
            stroke: '#fef08a',
            fg: '#0f172a',
            onTap: () => { audio.pong(); advanceNextRound(); }
          });
        }
      } else {
        endBtns.push({
          label: `🏆 查看 ${totR} 局总账单`,
          w: 186,
          bg: '#f59e0b',
          stroke: '#fef08a',
          fg: '#0f172a',
          onTap: () => { audio.hu(); screen = 'match_end'; }
        });
        if (!isCloudGuest()) {
          endBtns.push({
            label: `🔄 再开 ${totR} 局`,
            w: 142,
            bg: '#10b981',
            stroke: '#a7f3d0',
            fg: '#0f172a',
            onTap: () => {
              audio.pong();
              startMatch(mode, {
                opponent: round.opponentProfile,
                roomCode: round.roomCode,
                cloudOnline: round.cloudOnline,
                cloudSeats: inviteRoom && inviteRoom.cloudReady ? inviteRoom.seats : null,
                hotseat: round.hotseat,
                totalRounds: totR
              });
            }
          });
        }
      }

      const gap = 14;
      const totalBtnW = endBtns.reduce((acc, b) => acc + b.w, 0) + (endBtns.length - 1) * gap;
      let bx = W / 2 - totalBtnW / 2;
      endBtns.forEach((eb) => {
        render.fillRR(ctx, bx, by, eb.w, 44, 14, eb.bg, eb.stroke, 1.6);
        ctx.fillStyle = eb.fg;
        ctx.font = '800 13.5px sans-serif';
        ctx.fillText(eb.label, bx + eb.w / 2, by + 22.5);
        buttons.push({ x: bx, y: by, w: eb.w, h: 44, onTap: eb.onTap });
        bx += eb.w + gap;
      });
    }

    function drawMatchEndModal() {
      ctx.fillStyle = 'rgba(5, 10, 20, 0.86)';
      ctx.fillRect(0, 0, W, H);

      if (!match) return;
      const cfg = mj.RULESETS[match.ruleset] || mj.RULESETS.shenyang;
      const doneR = Math.max(1, match.completedRounds || match.currentRound);
      const mw = 736;
      const mh = 436;
      const mx = (W - mw) / 2;
      const my = (H - mh) / 2;
      render.drawPanelFrame(ctx, mx, my, mw, mh, 24, { accent: '#fde047', headerH: 76 });

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fde047';
      ctx.font = '900 23px sans-serif';
      ctx.fillText(`🏆 ${cfg.name} · ${doneR}局对战总结算账单`, W / 2, my + 36);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '700 13.5px sans-serif';
      const tierInfoStr = match.tierName ? ` · ${match.tierName} (${match.stakeMult || 1}倍)` : '';
      ctx.fillText(`本场已完成 ${doneR}/${match.totalRounds} 局${tierInfoStr} · 累计输赢明细`, W / 2, my + 64);

      const ranked = [...match.players]
        .map((p) => ({ ...p, net: p.beans - p.initialBeans }))
        .sort((a, b) => b.net - a.net);
      const topNet = ranked[0] ? ranked[0].net : 0;
      const matchTitles = assignMatchTitles(ranked);

      const rowH = ranked.length <= 2 ? 84 : 62;
      const rowGap = ranked.length <= 2 ? 16 : 9;
      const listStartY = ranked.length <= 2 ? my + 108 : my + 90;

      ranked.forEach((p, rankIdx) => {
        const ry = listStartY + rankIdx * (rowH + rowGap);
        const rx = mx + 30;
        const rw = mw - 60;
        const isBigWinner = p.net > 0 && p.net === topNet;
        const rowBg = isBigWinner ? 'rgba(245, 158, 11, 0.14)' : 'rgba(30, 41, 59, 0.9)';
        const rowBorder = isBigWinner
          ? '#fde047'
          : p.net > 0
            ? 'rgba(52, 211, 153, 0.55)'
            : p.net < 0
              ? 'rgba(251, 113, 133, 0.45)'
              : 'rgba(148, 163, 184, 0.3)';
        render.fillRR(ctx, rx, ry, rw, rowH, 15, rowBg, rowBorder, isBigWinner ? 2 : 1.2);

        // 名次徽章
        const medals = ['🥇', '🥈', '🥉', '4'];
        ctx.textAlign = 'center';
        ctx.font = rankIdx < 3 ? '22px sans-serif' : '800 15px sans-serif';
        ctx.fillStyle = '#cbd5e1';
        ctx.fillText(medals[rankIdx] || String(rankIdx + 1), rx + 28, ry + rowH / 2);

        // 头像与昵称
        drawCircularAvatar(rx + 68, ry + rowH / 2, 18, p.avatar, p.avatarUrl);

        ctx.textAlign = 'left';
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 15.5px sans-serif';
        const nameDisplay = String(p.name || '').slice(0, 7);
        ctx.fillText(nameDisplay, rx + 96, ry + rowH / 2 - 10);

        // 趣味战报称号徽章（适合微信群截图调侃！）
        const mt = matchTitles[p.idx];
        if (mt) {
          const tw = Math.max(84, mt.badge.length * 11 + 14);
          render.fillRR(ctx, rx + 188, ry + rowH / 2 - 21, tw, 21, 7, mt.color);
          ctx.textAlign = 'center';
          ctx.fillStyle = '#0f172a';
          ctx.font = '800 10.5px sans-serif';
          ctx.fillText(mt.badge, rx + 188 + tw / 2, ry + rowH / 2 - 10);
        }

        // 胡牌/自摸/点炮与积分变化轨迹
        ctx.textAlign = 'left';
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '700 12.5px sans-serif';
        const eggNote = (p.eggsReceived || 0) > 0 ? ` · 被砸${p.eggsReceived}次` : '';
        ctx.fillText(
          `胡${p.wins}局 (自摸${p.selfDraws} · 点炮${p.chucks}${eggNote}) | ${p.initialBeans}→${p.beans}`,
          rx + 96,
          ry + rowH / 2 + 14
        );

        // 右侧醒目总输赢积分
        const netStr = p.net > 0 ? `+${p.net} 分` : p.net < 0 ? `${p.net} 分` : '0 分';
        const pillCol = p.net > 0 ? 'rgba(16, 185, 129, 0.22)' : p.net < 0 ? 'rgba(225, 29, 72, 0.22)' : 'rgba(71, 85, 105, 0.35)';
        const textCol = p.net > 0 ? '#4ade80' : p.net < 0 ? '#fda4af' : '#e2e8f0';
        render.fillRR(ctx, rx + rw - 142, ry + (rowH - 36) / 2, 124, 36, 11, pillCol, rowBorder, 1);
        ctx.textAlign = 'center';
        ctx.fillStyle = textCol;
        ctx.font = '900 16px sans-serif';
        ctx.fillText(netStr, rx + rw - 80, ry + rowH / 2 + 0.5);
      });

      // 底部按钮
      const by = my + mh - 62;
      const btns = [
        {
          label: '🏠 返回大厅',
          w: 136,
          bg: 'rgba(51, 65, 85, 0.92)',
          stroke: '#94a3b8',
          fg: '#f8fafc',
          onTap: () => { audio.button(); screen = 'menu'; checkAutoBailout(); }
        }
      ];
      if (save.beans < BAILOUT_THRESHOLD) {
        btns.push({
          label: '🆘 领救济金',
          w: 136,
          bg: '#e11d48',
          stroke: '#fecdd3',
          fg: '#ffffff',
          onTap: () => { audio.button(); showBailoutModal = true; }
        });
      }
      if (match.mode === 'duo') {
        btns.push({
          label: '📤 邀请好友',
          w: 136,
          bg: '#07c160',
          stroke: '#bbf7d0',
          fg: '#ffffff',
          onTap: () => { triggerWeChatInvite(); screen = 'duo_lobby'; }
        });
      }
      if (isCloudGuest()) {
        btns.push({
          label: '⏳ 等待房主再开一局',
          w: 186,
          bg: 'rgba(51, 65, 85, 0.88)',
          stroke: '#94a3b8',
          fg: '#e2e8f0',
          onTap: () => { audio.button(); }
        });
      } else {
        btns.push({
          label: `🔄 再开 ${match.totalRounds} 局`,
          w: 168,
          bg: '#f59e0b',
          stroke: '#fef08a',
          fg: '#0f172a',
          onTap: () => {
            audio.pong();
            startMatch(match.mode, {
              opponent: match.opponentProfile,
              roomCode: match.roomCode,
              cloudOnline: match.cloudOnline,
              cloudSeats: inviteRoom && inviteRoom.cloudReady ? inviteRoom.seats : null,
              hotseat: match.hotseat,
              totalRounds: match.totalRounds
            });
          }
        });
      }

      const gap = 16;
      const totalW = btns.reduce((acc, b) => acc + b.w, 0) + (btns.length - 1) * gap;
      let bx = W / 2 - totalW / 2;
      btns.forEach((b) => {
        render.fillRR(ctx, bx, by, b.w, 44, 14, b.bg, b.stroke, 1.6);
        ctx.fillStyle = b.fg;
        ctx.font = '800 14px sans-serif';
        ctx.fillText(b.label, bx + b.w / 2, by + 22.5);
        buttons.push({ x: bx, y: by, w: b.w, h: 44, onTap: b.onTap });
        bx += b.w + gap;
      });
    }

    /**
     * 🎁 每日免费福利与积分获取中心（3页签：七日签到 & 破产救济金 / 每日任务 / 免费幸运大转盘）
     */
    function drawWelfareModal() {
      const wf = ensureDailyWelfare();
      ctx.fillStyle = 'rgba(5, 10, 20, 0.8)';
      ctx.fillRect(0, 0, W, H);

      const mw = 720;
      const mh = 456;
      const mx = (W - mw) / 2;
      const my = (H - mh) / 2;
      render.drawPanelFrame(ctx, mx, my, mw, mh, 22, { accent: '#fbbf24', headerH: 48 });

      buttons.push({ x: 0, y: 0, w: W, h: H, onTap: () => { audio.button(); showWelfareModal = false; } });
      buttons.push({ x: mx, y: my, w: mw, h: mh, onTap: () => {} });

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fde68a';
      ctx.font = '800 18px sans-serif';
      ctx.fillText('🎁 免费福利中心 · 零氪畅玩不断粮', mx + 22, my + 26);

      render.fillRR(ctx, mx + mw - 210, my + 12, 126, 26, 9, 'rgba(245, 158, 11, 0.22)', '#fbbf24', 1);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fde047';
      ctx.font = '800 11.5px sans-serif';
      ctx.fillText(`🏅 积分 ${save.beans}`, mx + mw - 147, my + 25.5);

      render.fillRR(ctx, mx + mw - 72, my + 12, 52, 26, 9, '#475569');
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 11.5px sans-serif';
      ctx.fillText('关闭', mx + mw - 46, my + 25.5);
      buttons.push({ x: mx + mw - 72, y: my + 12, w: 52, h: 26, onTap: () => { audio.button(); showWelfareModal = false; } });

      // 3大福利页签
      const tabs = [
        { id: 'signin', label: !wf.signedToday ? '📅 签到与救济 ●' : '📅 签到与救济' },
        { id: 'tasks', label: '🎯 每日任务' },
        { id: 'wheel', label: `🎡 幸运转盘 (${Math.max(0, DAILY_WHEEL_LIMIT - wf.wheelSpinsUsed)}次)` }
      ];
      const tw = 216;
      tabs.forEach((tb, i) => {
        const tx = mx + 22 + i * (tw + 14);
        const ty = my + 56;
        const active = welfareTab === tb.id;
        render.fillRR(ctx, tx, ty, tw, 32, 10, active ? '#f59e0b' : 'rgba(30, 41, 59, 0.92)', active ? '#fef08a' : 'rgba(255,255,255,0.16)', 1.2);
        ctx.textAlign = 'center';
        ctx.fillStyle = active ? '#0f172a' : '#e2e8f0';
        ctx.font = '800 12px sans-serif';
        ctx.fillText(tb.label, tx + tw / 2, ty + 16.5);
        buttons.push({ x: tx, y: ty, w: tw, h: 32, onTap: () => { audio.button(); welfareTab = tb.id; } });
      });

      const bodyY = my + 100;

      // ==================== 页签 1：七日签到 + 破产救济金 + 邀友奖 ====================
      if (welfareTab === 'signin') {
        ctx.textAlign = 'left';
        ctx.fillStyle = '#bae6fd';
        ctx.font = '800 13px sans-serif';
        ctx.fillText(`📅 连续七日签到（已连签 ${wf.signInStreak} 天，每日免费领积分）`, mx + 24, bodyY + 10);

        const cw = 88;
        const gap = 9;
        const curDayIdx = wf.signedToday ? ((wf.signInStreak - 1 + 7) % 7) : (wf.signInStreak % 7);
        SIGNIN_REWARDS.forEach((pts, idx) => {
          const cx = mx + 22 + idx * (cw + gap);
          const cy = bodyY + 26;
          const isPast = idx < wf.signInStreak && !(idx === curDayIdx && !wf.signedToday);
          const isToday = idx === curDayIdx && !wf.signedToday;
          render.drawGlassCard(ctx, cx, cy, cw, 104, 12, {
            top: isToday ? 'rgba(180, 83, 9, 0.45)' : 'rgba(26, 39, 64, 0.9)',
            bottom: isToday ? 'rgba(120, 53, 15, 0.6)' : 'rgba(13, 21, 38, 0.95)',
            border: isToday ? '#fde047' : isPast ? '#34d399' : 'rgba(255,255,255,0.16)',
            lw: isToday ? 2.2 : 1.1,
            glow: isToday ? 'rgba(253, 224, 71, 0.45)' : ''
          });
          ctx.textAlign = 'center';
          ctx.fillStyle = isToday ? '#fef08a' : '#e2e8f0';
          ctx.font = '800 12px sans-serif';
          ctx.fillText(`第 ${idx + 1} 天`, cx + cw / 2, cy + 18);

          ctx.font = '24px sans-serif';
          ctx.fillText(idx === 6 ? '👑' : '🏅', cx + cw / 2, cy + 48);

          ctx.fillStyle = '#fde047';
          ctx.font = '900 14.5px sans-serif';
          ctx.fillText(`+${pts}`, cx + cw / 2, cy + 74);

          ctx.fillStyle = isPast ? '#6ee7b7' : isToday ? '#fef08a' : '#cbd5e1';
          ctx.font = '800 11.5px sans-serif';
          ctx.fillText(isPast ? '✅ 已领' : isToday ? '点此领取' : '待解锁', cx + cw / 2, cy + 92);

          if (isToday) {
            buttons.push({ x: cx, y: cy, w: cw, h: 104, onTap: claimDailySignIn });
          }
        });

        // 一键签到按钮
        const signBtnY = bodyY + 142;
        if (!wf.signedToday) {
          render.drawGlossyBtn(ctx, W / 2 - 120, signBtnY, 240, 38, 12, {
            top: '#fbbf24',
            bottom: '#d97706',
            lip: '#92400e',
            stroke: '#fef08a',
            lw: 1.4
          });
          ctx.textAlign = 'center';
          ctx.fillStyle = '#0f172a';
          ctx.font = '900 13.5px sans-serif';
          ctx.fillText(`✨ 立即签到领取 +${SIGNIN_REWARDS[wf.signInStreak % 7]} 积分`, W / 2, signBtnY + 19.5);
          buttons.push({ x: W / 2 - 120, y: signBtnY, w: 240, h: 38, onTap: claimDailySignIn });
        } else {
          render.fillRR(ctx, W / 2 - 110, signBtnY, 220, 34, 11, 'rgba(16, 185, 129, 0.2)', '#34d399', 1);
          ctx.textAlign = 'center';
          ctx.fillStyle = '#6ee7b7';
          ctx.font = '800 12px sans-serif';
          ctx.fillText('✅ 今日已签到，明天记得继续来领哦！', W / 2, signBtnY + 17.5);
        }

        // 下方双保障卡：🆘 破产救济金 + 📤 每日邀好友领分
        const cardY = bodyY + 194;
        const leftBailW = 342;
        const remBail = Math.max(0, DAILY_BAILOUT_LIMIT - wf.bailoutUsed);
        const canBail = save.beans < BAILOUT_THRESHOLD && (remBail > 0 || save.beans < 100);
        render.drawGlassCard(ctx, mx + 22, cardY, leftBailW, 134, 14, {
          border: canBail ? '#fb7185' : 'rgba(255,255,255,0.18)',
          lw: canBail ? 1.8 : 1.1
        });
        ctx.textAlign = 'left';
        ctx.fillStyle = '#fecdd3';
        ctx.font = '800 15px sans-serif';
        ctx.fillText('🆘 破产救济金（输光永不卡关！）', mx + 36, cardY + 24);
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '600 12.5px sans-serif';
        ctx.fillText(`低于 ${BAILOUT_THRESHOLD} 分，每日免费领 ${DAILY_BAILOUT_LIMIT} 次 +${BAILOUT_AMOUNT} 分`, mx + 36, cardY + 50);
        ctx.fillText(`今日余 ${remBail}/${DAILY_BAILOUT_LIMIT} 次（用完仍有 +${EMERGENCY_STIPEND} 无限低保）`, mx + 36, cardY + 71);

        if (canBail) {
          render.drawGlossyBtn(ctx, mx + 36, cardY + 88, 178, 34, 10, {
            top: '#fb7185',
            bottom: '#e11d48',
            lip: '#881337',
            stroke: '#fecdd3',
            lw: 1.2,
            shadow: false
          });
          ctx.textAlign = 'center';
          ctx.fillStyle = '#ffffff';
          ctx.font = '800 12px sans-serif';
          ctx.fillText(`🆘 立即领取 +${remBail > 0 ? BAILOUT_AMOUNT : EMERGENCY_STIPEND}分`, mx + 125, cardY + 105.5);
          buttons.push({ x: mx + 36, y: cardY + 88, w: 178, h: 34, onTap: claimBailout });
        } else {
          render.fillRR(ctx, mx + 36, cardY + 88, 196, 32, 9, 'rgba(51, 65, 85, 0.72)');
          ctx.textAlign = 'center';
          ctx.fillStyle = '#94a3b8';
          ctx.font = '700 11px sans-serif';
          ctx.fillText(`当前积分充足 (${save.beans}分，无需救济)`, mx + 134, cardY + 104.5);
        }

        const rightCardX = mx + 22 + leftBailW + 14;
        const rightCardW = mw - 44 - leftBailW - 14;
        render.drawGlassCard(ctx, rightCardX, cardY, rightCardW, 134, 14, {
          border: !wf.inviteRewardClaimed ? '#34d399' : 'rgba(255,255,255,0.16)',
          lw: 1.2
        });
        ctx.textAlign = 'left';
        ctx.fillStyle = '#a7f3d0';
        ctx.font = '800 15px sans-serif';
        ctx.fillText('🤝 每日邀好友领积分', rightCardX + 16, cardY + 24);
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '600 12.5px sans-serif';
        ctx.fillText('每日首次邀请好友立得 +200 分', rightCardX + 16, cardY + 50);
        ctx.fillText('解锁牌型图鉴还可领 +80~150 分！', rightCardX + 16, cardY + 71);

        render.drawGlossyBtn(ctx, rightCardX + 16, cardY + 88, 168, 34, 10, wf.inviteRewardClaimed
          ? { top: '#475569', bottom: '#334155', lip: '#1e293b', stroke: '#94a3b8', lw: 1, shadow: false }
          : { top: '#34d399', bottom: '#059669', lip: '#065f46', stroke: '#bbf7d0', lw: 1.2, shadow: false }
        );
        ctx.textAlign = 'center';
        ctx.fillStyle = wf.inviteRewardClaimed ? '#cbd5e1' : '#0f172a';
        ctx.font = '800 12px sans-serif';
        ctx.fillText(wf.inviteRewardClaimed ? '✅ 今日已领 +200' : '📤 邀好友领 +200分', rightCardX + 100, cardY + 105.5);
        buttons.push({
          x: rightCardX + 16,
          y: cardY + 88,
          w: 168,
          h: 34,
          onTap: () => { triggerWeChatInvite('', true); }
        });
      }

      // ==================== 页签 2：每日轻松任务 ====================
      else if (welfareTab === 'tasks') {
        DAILY_TASKS.forEach((tk, i) => {
          const ty = bodyY + 8 + i * 80;
          const prog = Math.min(tk.target, wf.tasks[tk.id] || 0);
          const done = prog >= tk.target;
          const claimed = Boolean(wf.claimedTasks[tk.id]);

          render.drawGlassCard(ctx, mx + 24, ty, mw - 48, 68, 13, {
            border: done && !claimed ? '#fde047' : 'rgba(255,255,255,0.16)',
            lw: done && !claimed ? 1.8 : 1.1
          });
          ctx.textAlign = 'center';
          ctx.font = '26px sans-serif';
          ctx.fillText(tk.icon, mx + 58, ty + 34);

          ctx.textAlign = 'left';
          ctx.fillStyle = '#f8fafc';
          ctx.font = '800 14px sans-serif';
          ctx.fillText(tk.title, mx + 88, ty + 22);

          const barX = mx + 88;
          const barY = ty + 40;
          const barW = 280;
          render.fillRR(ctx, barX, barY, barW, 12, 6, 'rgba(15, 23, 42, 0.85)', 'rgba(255,255,255,0.12)', 1);
          if (prog > 0) {
            render.fillRR(ctx, barX, barY, Math.max(12, Math.round(barW * (prog / tk.target))), 12, 6, done ? '#10b981' : '#38bdf8');
          }
          ctx.fillStyle = '#94a3b8';
          ctx.font = '700 11px sans-serif';
          ctx.fillText(`${prog} / ${tk.target}`, barX + barW + 12, barY + 6.5);

          const btnX = mx + mw - 166;
          if (claimed) {
            render.fillRR(ctx, btnX, ty + 18, 126, 32, 10, 'rgba(51, 65, 85, 0.8)');
            ctx.textAlign = 'center';
            ctx.fillStyle = '#6ee7b7';
            ctx.font = '800 12px sans-serif';
            ctx.fillText('✅ 已领取', btnX + 63, ty + 34.5);
          } else if (done) {
            render.drawGlossyBtn(ctx, btnX, ty + 17, 126, 34, 10, {
              top: '#fbbf24',
              bottom: '#d97706',
              lip: '#92400e',
              stroke: '#fef08a',
              lw: 1.2,
              shadow: false
            });
            ctx.textAlign = 'center';
            ctx.fillStyle = '#0f172a';
            ctx.font = '900 12px sans-serif';
            ctx.fillText(`领取 +${tk.reward}分`, btnX + 63, ty + 34.5);
            buttons.push({ x: btnX, y: ty + 17, w: 126, h: 34, onTap: () => claimDailyTask(tk.id) });
          } else {
            render.fillRR(ctx, btnX, ty + 18, 126, 32, 10, 'rgba(30, 41, 59, 0.9)', 'rgba(253, 224, 71, 0.35)', 1);
            ctx.textAlign = 'center';
            ctx.fillStyle = '#fde047';
            ctx.font = '800 12px sans-serif';
            ctx.fillText(`奖励 +${tk.reward}分`, btnX + 63, ty + 34.5);
          }
        });
      }

      // ==================== 页签 3：每日免费幸运转盘（真实旋转动画！） ====================
      else {
        const cx = mx + 210;
        const cy = bodyY + 166;
        const R = 136;
        const sliceRad = (Math.PI * 2) / WHEEL_SLICES.length;

        ctx.save();
        ctx.shadowColor = 'rgba(251, 191, 36, 0.45)';
        ctx.shadowBlur = 18;
        ctx.fillStyle = '#b45309';
        ctx.beginPath();
        ctx.arc(cx, cy, R + 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, R + 12, 0, Math.PI * 2);
        ctx.stroke();

        WHEEL_SLICES.forEach((sl, i) => {
          const a0 = wheelState.angle + i * sliceRad;
          const a1 = a0 + sliceRad;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, R, a0, a1);
          ctx.closePath();
          ctx.fillStyle = sl.color;
          ctx.fill();
          ctx.strokeStyle = 'rgba(254, 240, 138, 0.55)';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(a0 + sliceRad / 2);
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#fef08a';
          ctx.font = '900 14px sans-serif';
          ctx.fillText(sl.label, R - 14, 0);
          ctx.restore();
        });

        ctx.fillStyle = '#ef4444';
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy - R + 14);
        ctx.lineTo(cx - 12, cy - R - 14);
        ctx.lineTo(cx + 12, cy - R - 14);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(cx, cy, 30, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#0f172a';
        ctx.font = '900 13px sans-serif';
        ctx.fillText(wheelState.spinning ? '转动中' : '抽奖', cx, cy + 0.5);
        buttons.push({ x: cx - 32, y: cy - 32, w: 64, h: 64, onTap: startWheelSpin });

        const rx = mx + 388;
        const leftSpins = Math.max(0, DAILY_WHEEL_LIMIT - wf.wheelSpinsUsed);
        const paidLeft = Math.max(0, DAILY_PAID_WHEEL_LIMIT - (wf.paidSpinsUsed || 0));
        const canSpinFree = leftSpins > 0 && !wheelState.spinning;
        const canSpinPaid = leftSpins === 0 && paidLeft > 0 && !wheelState.spinning;
        render.drawGlassCard(ctx, rx, bodyY + 20, 302, 290, 16, { border: 'rgba(251, 191, 36, 0.45)', lw: 1.4 });
        ctx.textAlign = 'center';
        ctx.fillStyle = '#fde68a';
        ctx.font = '900 20px sans-serif';
        ctx.fillText('🎡 幸运招财大转盘', rx + 151, bodyY + 54);

        ctx.fillStyle = '#e2e8f0';
        ctx.font = '700 13px sans-serif';
        ctx.fillText('每天免费 3 次 · 超出可花150分加抽', rx + 151, bodyY + 88);
        ctx.fillText('最高可中 💎 1200 积分大奖！', rx + 151, bodyY + 112);

        render.fillRR(ctx, rx + 34, bodyY + 136, 234, 36, 10, 'rgba(15, 23, 42, 0.82)', 'rgba(255,255,255,0.18)', 1);
        ctx.fillStyle = leftSpins > 0 ? '#4ade80' : paidLeft > 0 ? '#fde047' : '#94a3b8';
        ctx.font = '800 13.5px sans-serif';
        ctx.fillText(
          leftSpins > 0 ? `今日免费次数：${leftSpins} / ${DAILY_WHEEL_LIMIT}` : `积分加抽剩余：${paidLeft} / ${DAILY_PAID_WHEEL_LIMIT} 次`,
          rx + 151,
          bodyY + 154.5
        );

        if (wheelState.lastPrizeText) {
          ctx.fillStyle = '#fde047';
          ctx.font = '800 14.5px sans-serif';
          ctx.fillText(wheelState.lastPrizeText, rx + 151, bodyY + 194);
        }

        render.drawGlossyBtn(ctx, rx + 34, bodyY + 220, 234, 52, 14, canSpinFree
          ? { top: '#fbbf24', bottom: '#d97706', lip: '#92400e', stroke: '#fef08a', lw: 1.5 }
          : canSpinPaid
            ? { top: '#34d399', bottom: '#059669', lip: '#065f46', stroke: '#a7f3d0', lw: 1.5 }
            : { top: '#475569', bottom: '#334155', lip: '#1e293b', stroke: '#94a3b8', lw: 1, shadow: false }
        );
        ctx.fillStyle = (canSpinFree || canSpinPaid) ? '#0f172a' : '#cbd5e1';
        ctx.font = '900 15.5px sans-serif';
        ctx.fillText(
          wheelState.spinning
            ? '🌀 幸运转动中...'
            : leftSpins > 0
              ? '✨ 免费转一次！'
              : paidLeft > 0
                ? `🪙 花${WHEEL_EXTRA_COST}分再抽一次`
                : '今日次数已全部用完',
          rx + 151,
          bodyY + 246.5
        );
        buttons.push({ x: rx + 34, y: bodyY + 220, w: 234, h: 52, onTap: startWheelSpin });
      }
    }

    /**
     * 🆘 暖心破产救济金弹窗（积分输没了自动弹出，一键领取继续畅玩！）
     */
    function drawBailoutModal() {
      const wf = ensureDailyWelfare();
      const remBail = Math.max(0, DAILY_BAILOUT_LIMIT - wf.bailoutUsed);
      const grant = remBail > 0 ? BAILOUT_AMOUNT : EMERGENCY_STIPEND;

      ctx.fillStyle = 'rgba(5, 10, 20, 0.82)';
      ctx.fillRect(0, 0, W, H);

      const mw = 460;
      const mh = 264;
      const mx = (W - mw) / 2;
      const my = (H - mh) / 2;
      render.drawPanelFrame(ctx, mx, my, mw, mh, 22, { accent: '#fb7185', headerH: 48 });

      buttons.push({ x: mx, y: my, w: mw, h: mh, onTap: () => {} });

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fecdd3';
      ctx.font = '900 19px sans-serif';
      ctx.fillText('🆘 暖心救济金 · 东山再起！', W / 2, my + 26);

      ctx.font = '44px sans-serif';
      ctx.fillText('🧧', W / 2, my + 86);

      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 13.5px sans-serif';
      ctx.fillText(`当前仅剩 ${save.beans} 积分，送你一笔免费翻盘启动金！`, W / 2, my + 132);

      ctx.fillStyle = '#fde047';
      ctx.font = '900 18px sans-serif';
      ctx.fillText(
        remBail > 0 ? `+${grant} 免费积分（今日剩余 ${remBail}/${DAILY_BAILOUT_LIMIT} 次）` : `+${grant} 兜底低保积分（不限次）`,
        W / 2,
        my + 164
      );

      render.drawGlossyBtn(ctx, W / 2 - 125, my + 194, 250, 46, 14, {
        top: '#fbbf24',
        bottom: '#d97706',
        lip: '#92400e',
        stroke: '#fef08a',
        lw: 1.5
      });
      ctx.fillStyle = '#0f172a';
      ctx.font = '900 15px sans-serif';
      ctx.fillText(`🎁 立即领取 +${grant} 积分`, W / 2, my + 217.5);
      buttons.push({ x: W / 2 - 125, y: my + 194, w: 250, h: 46, onTap: claimBailout });
    }

    platform.onTap((x, y) => {
      if (typeof audio.unlockAndStartBgm === 'function') audio.unlockAndStartBgm();
      for (let i = buttons.length - 1; i >= 0; i--) {
        const b = buttons[i];
        if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
          b.onTap();
          return;
        }
      }
    });

    let lastTs = Date.now();
    function loop() {
      const now = Date.now();
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      update(dt);

      ctx.setTransform(platform.dpr, 0, 0, platform.dpr, 0, 0);
      ctx.fillStyle = '#0b1120';
      ctx.fillRect(0, 0, platform.canvas.width / platform.dpr, platform.canvas.height / platform.dpr);

      ctx.save();
      ctx.translate(platform.offsetX, platform.offsetY);
      ctx.scale(platform.renderScale, platform.renderScale);
      renderAll();
      ctx.restore();

      const raf = typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame
        : (fn) => setTimeout(fn, 16);
      raf(loop);
    }

    loop();
  }

  const exported = { runGame };
  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
  else root.MJGame = exported;
})(typeof globalThis !== 'undefined' ? globalThis : this);
