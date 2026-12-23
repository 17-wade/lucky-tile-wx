/**
 * 《饭饭碰碰屋》主引擎
 * 支持沈阳 / 辽阳 / 四川三大玩法，听牌番数实时计算、杠牌、定缺、血战到底与智能托管
 */
(function (root) {
  const SAVE_KEY = 'lucky_tile_wx_save_v2';
  const INITIAL_BEANS = 2000;
  const ROUND_OPTIONS = [1, 4, 8, 12];

  const AI_PROFILES = [
    { name: '露露', avatar: '🐰' },
    { name: '小柴', avatar: '🐶' },
    { name: '橘猫', avatar: '🐱' }
  ];

  function runGame(deps) {
    const { platform, audio, mj, render } = deps;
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
      muted: false
    };
    if (!save.economyV3) {
      save.beans = Math.max(Number(save.beans) || 0, INITIAL_BEANS);
      save.economyV3 = true;
    }
    if (!ROUND_OPTIONS.includes(save.matchRounds)) save.matchRounds = 4;
    if (save.ruleset === 'xiyangtai') save.ruleset = 'jiajiawan';
    if (!mj.RULESETS[save.ruleset]) save.ruleset = 'shenyang';
    audio.setMuted(Boolean(save.muted));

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
    let rulesTab = save.ruleset;
    let match = null;
    let round = null;
    let inviteRoom = null;
    let buttons = [];
    const particles = [];
    const floatTexts = [];

    function persist() {
      platform.setStorage(SAVE_KEY, save);
    }

    function toggleSound() {
      save.muted = audio.toggleMute();
      persist();
    }

    function generateRoomCode() {
      return String(Math.floor(100000 + Math.random() * 900000));
    }

    function buildRoomSharePayload() {
      const cfg = mj.RULESETS[save.ruleset];
      if (inviteRoom) {
        return {
          title: `🀄 来【饭饭碰碰屋】1v1 搓${save.matchRounds}局${cfg.name}！房间号：${inviteRoom.code}`,
          query: `mode=duo&room=${inviteRoom.code}&ruleset=${save.ruleset}&rounds=${save.matchRounds}&host=好友`
        };
      }
      return {
        title: `🀄 来【饭饭碰碰屋】一起玩${cfg.name}，好运连连！`,
        query: `mode=duo&ruleset=${save.ruleset}&rounds=${save.matchRounds}`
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

    function openDuoLobby(opts = {}) {
      const code = opts.code || generateRoomCode();
      const nextRule = opts.ruleset ? mj.normalizeRulesetId(opts.ruleset) : null;
      if (nextRule && mj.RULESETS[nextRule]) {
        save.ruleset = nextRule;
      }
      if (opts.rounds && ROUND_OPTIONS.includes(Number(opts.rounds))) {
        save.matchRounds = Number(opts.rounds);
      }
      persist();
      inviteRoom = {
        code,
        isHost: opts.isHost !== false,
        inviteSent: false,
        friendJoined: Boolean(opts.friendJoined),
        friendProfile: opts.friendProfile || { name: '微信好友', avatar: '🐼' },
        toast: opts.toast || '',
        toastTimer: opts.toast ? 3.5 : 0
      };
      mode = 'duo';
      screen = 'duo_lobby';
    }

    function triggerWeChatInvite() {
      if (!inviteRoom) openDuoLobby();
      const payload = buildRoomSharePayload();
      platform.shareInvite(payload);
      inviteRoom.inviteSent = true;
      audio.invite();
      setRoomToast(
        platform.isWeChat
          ? `📨 已发出房间 #${inviteRoom.code} 邀请，等待好友点开进入！`
          : `🔗 已复制房间 #${inviteRoom.code} 邀请链接，发给好友即可进房！`
      );
    }

    function handleIncomingQuery(query) {
      if (!query || !query.room) return;
      const roomCode = String(query.room).replace(/[^0-9A-Za-z]/g, '').slice(0, 8);
      if (!roomCode) return;
      const hostName = query.host ? String(query.host).slice(0, 6) : '微信好友';
      openDuoLobby({
        code: roomCode,
        ruleset: query.ruleset,
        rounds: query.rounds,
        isHost: false,
        friendJoined: true,
        friendProfile: { name: hostName, avatar: '🐼' },
        toast: `🎉 已加入好友房间 #${roomCode}，点击开始 1v1 对局！`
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
      const hotseat = mode === 'duo' && Boolean(opts.hotseat);
      const totalRounds = ROUND_OPTIONS.includes(Number(opts.totalRounds))
        ? Number(opts.totalRounds)
        : (save.matchRounds || 4);

      if (!hotseat && save.beans < 500) {
        save.beans = INITIAL_BEANS;
        persist();
      }
      const p0Beans = hotseat ? INITIAL_BEANS : save.beans;

      const players = [
        {
          idx: 0,
          name: hotseat ? '玩家A' : '你',
          avatar: '🦊',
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

      nextDealerIdx = -1;
      match = {
        mode,
        ruleset: save.ruleset,
        totalRounds,
        currentRound: 1,
        completedRounds: 0,
        roomCode: opts.roomCode || null,
        opponentProfile: opts.opponent || null,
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
        return;
      }
      match.currentRound += 1;
      startRound(match.mode, {
        opponent: match.opponentProfile,
        roomCode: match.roomCode,
        hotseat: match.hotseat
      }, true);
    }

    function startRound(selectedMode, opts = {}, withinMatch = false) {
      if (!withinMatch || !match || match.mode !== selectedMode || match.ruleset !== save.ruleset) {
        startMatch(selectedMode, opts);
        return;
      }

      mode = selectedMode;
      const cfg = mj.RULESETS[save.ruleset];
      const deck = mj.createDeck(save.ruleset);
      const seatCount = mode === 'duo' ? 2 : 4;
      const hotseat = match.hotseat;

      // 坐庄：首局随机定庄，后续连庄或下家上庄
      const dealerIdx = (nextDealerIdx >= 0 && nextDealerIdx < seatCount)
        ? nextDealerIdx
        : Math.floor(Math.random() * seatCount);

      // 辽阳 / 贾家湾玩法：翻1张牌，下张为混；辽阳额外有鸡枪与余16张黄庄
      let flipTile = -1;
      let wildId = -1;
      let jiQiangTiles = [];
      if (save.ruleset === 'liaoyang' || save.ruleset === 'jiajiawan') {
        flipTile = deck.pop();
        wildId = mj.getNextTile(flipTile);
        if (save.ruleset === 'liaoyang') jiQiangTiles = mj.getJiQiangTiles(flipTile);
      }
      const wallLimit = save.ruleset === 'liaoyang' ? 16 : 0;

      const seats = match.players.map((mp, idx) => ({
        idx,
        name: mp.name,
        avatar: mp.avatar,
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
        const jqStr = jiQiangTiles.length === 2
          ? ` 鸡枪:${mj.getTileName(jiQiangTiles[0])}/${mj.getTileName(jiQiangTiles[1])}`
          : '';
        startBanner = `🀄 ${roundTag} · 辽阳${roomTag} · 庄:${seats[dealerIdx].name} · 翻${mj.getTileName(flipTile)}→混【${mj.getTileName(wildId)}】${jqStr}`;
      } else if (save.ruleset === 'jiajiawan') {
        startBanner = `🀄 ${roundTag} · 贾家湾${roomTag} · 庄:${seats[dealerIdx].name} · 翻${mj.getTileName(flipTile)}→混【${mj.getTileName(wildId)}】`;
      } else if (cfg.needDingque) {
        startBanner = `🌶️ ${roundTag} · ${cfg.name}${roomTag} · 请先选择本局定缺花色`;
      }

      const initViewSeat = hotseat ? dealerIdx : 0;
      round = {
        ruleset: save.ruleset,
        roomCode: match.roomCode,
        opponentProfile: match.opponentProfile,
        hotseat,
        viewSeat: initViewSeat,
        activeHumanSeat: initViewSeat,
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
        aiTimer: 0.6,
        autoPlay: false,
        autoTimer: 0.45,
        selectedTileIdx: -1,
        lastDiscard: null,
        claimOptions: { canHu: false, canKong: false, canPong: false, chiOptions: [] },
        winners: [],
        bannerText: startBanner,
        bannerTimer: 4.0,
        winResult: null
      };

      screen = 'playing';
      audio.deal();
      if (!cfg.needDingque) {
        drawForSeat(dealerIdx, true);
      }
    }

    function confirmHumanDingque(suit) {
      if (!round || round.phase !== 'dingque') return;
      const me = round.seats[0];
      me.dingque = suit;
      me.hand = mj.sortHand(me.hand, -1, suit);
      audio.pong();
      const suitName = suit === 'wan' ? '万' : suit === 'tong' ? '筒' : '条';
      round.bannerText = `🌶️ 定缺完成：本局缺【${suitName}】，请优先打出缺门牌！`;
      round.bannerTimer = 3.0;
      drawForSeat(0);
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
      if (tileId === round.jiQiangTiles[0]) return '鸡';
      if (tileId === round.jiQiangTiles[1]) return '枪';
      return '';
    }

    function switchHumanView(targetIdx) {
      round.activeHumanSeat = targetIdx;
      if (round.hotseat && targetIdx !== round.viewSeat) {
        round.handoffTarget = targetIdx;
      } else {
        round.viewSeat = targetIdx;
      }
    }

    function drawForSeat(seatIdx, silent = false, fromKong = false) {
      if (!round) return;
      if (round.wall.length <= round.wallLimit) {
        finishRoundDraw();
        return;
      }
      const seat = round.seats[seatIdx];
      const tile = round.wall.pop();
      // 抓牌后暂放手牌末尾（不立刻归入牌堆排序），待打出一张牌后再自动归位排序
      seat.hand.push(tile);
      seat.justDrew = true;
      seat.drawCount = (seat.drawCount || 0) + 1;
      round.lastActionWasKong = Boolean(fromKong);
      if (!silent && seat.isHuman) audio.draw();

      if (seat.isHuman) {
        round.phase = 'player_discard';
        round.selectedTileIdx = -1;
        round.autoTimer = 0.45;
        switchHumanView(seatIdx);
      } else {
        round.phase = 'ai_think';
        round.aiTimer = 0.55;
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
      round.lastDiscard = { tileId, fromSeat: seatIdx };
      round.lastActionWasKong = false;
      round.selectedTileIdx = -1;
      audio.discard();

      // 辽阳麻将：误打混牌惩罚（本局不能胡，且黄庄剩余张数 +2）
      if (round.ruleset === 'liaoyang' && round.wildId >= 0 && tileId === round.wildId) {
        seat.discardedHun = true;
        round.wallLimit += 2;
        round.bannerText = `⚠️ ${seat.name} 误打混牌【${mj.getTileName(tileId)}】！本局禁胡，黄庄线+2（剩${round.wallLimit}张荒庄）`;
        round.bannerTimer = 3.8;
      }

      // 检查其他人类玩家是否能胡/杠/碰/吃（混牌不可吃碰杠；支持同屏 1v1 双人互响应）
      const cfg = mj.RULESETS[round.ruleset];
      const isHun = round.wildId >= 0 && tileId === round.wildId;
      for (let step = 1; step < round.seats.length; step++) {
        const targetIdx = (seatIdx + step) % round.seats.length;
        const target = round.seats[targetIdx];
        if (!target.isHuman || target.won) continue;

        const canHu = Boolean(mj.canHu([...target.hand, tileId], round.wildId, target.dingque, {
          rulesetId: round.ruleset,
          melds: target.melds,
          discardedHun: target.discardedHun
        }));
        const sameCount = target.hand.filter((id) => id === tileId).length;
        const canKong = !isHun && sameCount === 3 && (!target.dingque || mj.getSuit(tileId) !== target.dingque);
        const canPong = !isHun && sameCount >= 2 && (!target.dingque || mj.getSuit(tileId) !== target.dingque);
        const prevSeatIdx = (targetIdx - 1 + round.seats.length) % round.seats.length;
        const chiOptions = (cfg.canChi && !isHun && seatIdx === prevSeatIdx)
          ? mj.getChiOptions(target.hand, tileId, round.wildId)
          : [];

        if (canHu || canKong || canPong || chiOptions.length > 0) {
          round.claimOptions = { canHu, canKong, canPong, chiOptions };
          round.phase = 'claim_prompt';
          round.autoTimer = 0.4;
          switchHumanView(targetIdx);
          audio.claimAlert();
          return;
        }
      }

      // 沈阳/辽阳/贾家湾玩法：让未开门的 AI 能合法碰牌或吃牌开门（混牌不可吃碰）
      if ((round.ruleset === 'shenyang' || round.ruleset === 'liaoyang' || round.ruleset === 'jiajiawan') && tileId !== round.wildId) {
        for (let step = 1; step < round.seats.length; step++) {
          const sIdx = (seatIdx + step) % round.seats.length;
          const ai = round.seats[sIdx];
          if (ai.isHuman || ai.won) continue;
          if (!mj.hasOpenDoor(ai.melds) && ai.hand.filter((id) => id === tileId).length >= 2) {
            let rem = 0;
            ai.hand = ai.hand.filter((id) => {
              if (id === tileId && rem < 2) { rem += 1; return false; }
              return true;
            });
            seat.discards.pop();
            ai.melds.push({ type: 'pong', tile: tileId, count: 3, tiles: [tileId, tileId, tileId], concealed: false });
            audio.pong();
            setBubble(ai, `✨ 碰${mj.getTileName(tileId)}开门!`);
            round.turn = sIdx;
            round.phase = 'ai_think';
            round.aiTimer = 0.5;
            return;
          }
        }
        if (cfg.canChi) {
          const nextIdx = (seatIdx + 1) % round.seats.length;
          const nextAi = round.seats[nextIdx];
          if (nextAi && !nextAi.isHuman && !nextAi.won && !mj.hasOpenDoor(nextAi.melds)) {
            const chiOpts = mj.getChiOptions(nextAi.hand, tileId, round.wildId);
            if (chiOpts.length > 0) {
              const co = chiOpts[0];
              seat.discards.pop();
              co.use.forEach((u) => {
                const idx = nextAi.hand.indexOf(u);
                if (idx >= 0) nextAi.hand.splice(idx, 1);
              });
              nextAi.melds.push({ type: 'chi', tile: tileId, count: 3, tiles: [...co.tiles], concealed: false });
              audio.pong();
              setBubble(nextAi, `🍃 吃${mj.getTileName(tileId)}开门!`);
              round.turn = nextIdx;
              round.phase = 'ai_think';
              round.aiTimer = 0.5;
              return;
            }
          }
        }
      }

      const nxt = nextActiveSeat(seatIdx);
      if (nxt === -1) {
        finishRoundDraw();
        return;
      }
      round.turn = nxt;
      drawForSeat(nxt);
    }

    function recordWinnerAndCheckEnd(seat, hand, melds, isSelfDraw, tingCount, extra = {}) {
      const fromSeatIdx = !isSelfDraw && round.lastDiscard ? round.lastDiscard.fromSeat : -1;
      const isDealerInvolved = seat.isDealer || (fromSeatIdx >= 0 && round.seats[fromSeatIdx].isDealer);
      const isHaidi = round.wall.length <= round.wallLimit + round.seats.length;
      const postWinBaoTile = (round.ruleset === 'liaoyang' && round.wall.length > 0)
        ? round.wall.pop()
        : -1;

      const win = mj.analyzeWin(hand, melds, round.wildId, isSelfDraw, round.ruleset, tingCount, seat.dingque, {
        ...extra,
        discardedHun: seat.discardedHun,
        jiQiangTiles: round.jiQiangTiles,
        isDealerInvolved,
        isKongWin: isSelfDraw && round.lastActionWasKong,
        isHaidi,
        postWinBaoTile
      });
      if (!win) return;

      if (seat.isHuman) audio.hu();
      else audio.lose();
      platform.vibrateLight();
      seat.won = true;

      // 坐庄流转：庄家胡连庄，闲家胡下家上庄
      nextDealerIdx = seat.isDealer ? round.dealerIdx : (round.dealerIdx + 1) % round.seats.length;

      // 全玩法真实零和豆数结算（胡牌豆由输家支付，不再凭空暴涨；贾家湾杠分已在开杠时独立实时结算）
      const cfg = mj.RULESETS[round.ruleset];
      const unitStake = (round.ruleset === 'jiajiawan' && win.baseCoins !== undefined)
        ? win.baseCoins
        : win.coins;
      const payers = round.seats.filter((s) => s.idx !== seat.idx && (!cfg.bloodBattle || !s.won));
      const activeOthers = payers.length > 0 ? payers : round.seats.filter((s) => s.idx !== seat.idx);

      let netWinCoins = 0;
      let settlementNote = '';
      if (!isSelfDraw && fromSeatIdx >= 0) {
        const payer = round.seats[fromSeatIdx];
        if (match && match.players[payer.idx]) match.players[payer.idx].chucks += 1;
        if (round.ruleset === 'liaoyang') {
          const shouldPay = unitStake * activeOthers.length;
          netWinCoins = transferBeans(payer, seat, shouldPay);
          const dropped = payer.beans === 0 ? '（已掉底）' : '';
          settlementNote = `点炮包${activeOthers.length}家 · ${payer.name}赔付 ${netWinCoins}豆${dropped}`;
        } else {
          netWinCoins = transferBeans(payer, seat, unitStake);
          settlementNote = `${payer.name} 点炮赔付 · 本局胡牌 +${netWinCoins}豆`;
        }
      } else {
        activeOthers.forEach((p) => {
          netWinCoins += transferBeans(p, seat, unitStake);
        });
        settlementNote = `自摸 ${activeOthers.length}家各付${unitStake}豆 · 共赢 +${netWinCoins}豆`;
      }

      if (match && match.players[seat.idx]) {
        match.players[seat.idx].wins += 1;
        if (isSelfDraw) match.players[seat.idx].selfDraws += 1;
      }
      if (seat.idx === 0 && !round.hotseat) {
        save.stars += 1;
        save.wins += 1;
        persist();
      }
      spawnBurst(W / 2, H / 2, '#fde047', 28);
      round.winners.push({
        seat,
        hand: mj.sortHand(hand, round.wildId, seat.dingque),
        melds: [...melds],
        ...win,
        coins: netWinCoins,
        settlementNote
      });

      const activeLeft = round.seats.filter((s) => !s.won).length;
      if (!cfg.bloodBattle || activeLeft <= 1) {
        if (!round.roundCounted && match) {
          match.completedRounds += 1;
          round.roundCounted = true;
        }
        round.winResult = round.winners[0];
        screen = 'round_end';
      } else {
        setBubble(seat, `🎉 胡啦 ${win.fan}番!`);
        round.bannerText = `🎉 ${seat.name} 胡牌 (${win.fan}番 ${win.tags[0]})，余家血战继续！`;
        round.bannerTimer = 3.0;
        const nxt = nextActiveSeat(seat.idx);
        round.turn = nxt;
        drawForSeat(nxt);
      }
    }

    function executeHumanHu(isSelfDraw, extra = {}) {
      const me = round.seats[round.activeHumanSeat];
      const fullHand = isSelfDraw ? me.hand : [...me.hand, round.lastDiscard.tileId];
      if (!isSelfDraw && round.lastDiscard) {
        round.seats[round.lastDiscard.fromSeat].discards.pop();
      }
      const baseHand = isSelfDraw ? me.hand.slice(0, -1) : me.hand;
      const tings = mj.getTingDetails(baseHand, me.melds, round.wildId, round.ruleset, me.dingque, {
        discardedHun: me.discardedHun,
        jiQiangTiles: round.jiQiangTiles
      });
      recordWinnerAndCheckEnd(me, fullHand, me.melds, isSelfDraw, tings.length || 1, extra);
    }

    function executeHumanChi(chiOpt) {
      const me = round.seats[round.activeHumanSeat];
      const { tileId, fromSeat } = round.lastDiscard;
      round.seats[fromSeat].discards.pop();
      chiOpt.use.forEach((u) => {
        const idx = me.hand.indexOf(u);
        if (idx >= 0) me.hand.splice(idx, 1);
      });
      me.justDrew = false;
      me.hand = mj.sortHand(me.hand, round.wildId, me.dingque);
      me.melds.push({ type: 'chi', tile: tileId, count: 3, tiles: [...chiOpt.tiles], concealed: false });
      audio.pong();
      setBubble(me, `🍃 吃 ${mj.getTileName(tileId)}!`);
      round.turn = me.idx;
      round.phase = 'player_discard';
      round.selectedTileIdx = -1;
    }

    function executeHumanPongOrKong(isKong) {
      const me = round.seats[round.activeHumanSeat];
      const { tileId, fromSeat } = round.lastDiscard;
      const discarder = round.seats[fromSeat];
      discarder.discards.pop();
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
      if (isKong) audio.kong();
      else audio.pong();

      if (isKong) {
        const kongUnit = 8; // 明杠由点杠家赔付 8 豆
        const got = transferBeans(discarder, me, kongUnit);
        setBubble(me, `⚡ 明杠 +${got}豆!`);
        round.turn = me.idx;
        drawForSeat(me.idx, false, true);
      } else {
        setBubble(me, '✨ 碰！');
        round.turn = me.idx;
        round.phase = 'player_discard';
        round.selectedTileIdx = -1;
      }
    }

    function executeSpecialKong(opt) {
      const me = round.seats[round.activeHumanSeat];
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
      const perOpp = round.ruleset === 'jiajiawan' ? (isAnKong ? 8 : 4) : 6;
      let totalGot = 0;
      round.seats.forEach((s) => {
        if (s.idx !== me.idx && !s.won) totalGot += transferBeans(s, me, perOpp);
      });
      audio.kong();
      setBubble(me, `${opt.label} +${totalGot}豆!`);
      round.bannerText = `⚡ ${me.name} 亮出 ${opt.label}（各家付${perOpp}豆 · 共+${totalGot}豆）并补牌！`;
      round.bannerTimer = 3.2;
      drawForSeat(me.idx, false, true);
    }

    function getConcealedKongTile(hand, wildId) {
      const counts = {};
      for (const id of hand) {
        if (id === wildId) continue;
        counts[id] = (counts[id] || 0) + 1;
        if (counts[id] === 4) return id;
      }
      return -1;
    }

    function executeConcealedKong(tileId) {
      const me = round.seats[round.activeHumanSeat];
      me.hand = me.hand.filter((id) => id !== tileId);
      me.justDrew = false;
      me.hand = mj.sortHand(me.hand, round.wildId, me.dingque);
      me.melds.push({ type: 'kong', tile: tileId, count: 4, tiles: [tileId, tileId, tileId, tileId], concealed: true });
      const perOpp = 8; // 暗杠在场其余各家赔付 8 豆
      let totalGot = 0;
      round.seats.forEach((s) => {
        if (s.idx !== me.idx && !s.won) totalGot += transferBeans(s, me, perOpp);
      });
      audio.kong();
      setBubble(me, `⚡ 暗杠 +${totalGot}豆!`);
      drawForSeat(me.idx, false, true);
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

      if (inviteRoom && inviteRoom.toastTimer > 0) {
        inviteRoom.toastTimer = Math.max(0, inviteRoom.toastTimer - dt);
      }

      if (screen !== 'playing' || !round) return;

      if (round.bannerTimer > 0) round.bannerTimer = Math.max(0, round.bannerTimer - dt);
      for (const s of round.seats) {
        if (s.bubbleTimer > 0) s.bubbleTimer = Math.max(0, s.bubbleTimer - dt);
      }

      // 托管自动操作
      if (round.autoPlay && !round.seats[0].won) {
        if (round.phase === 'dingque') {
          confirmHumanDingque(mj.pickRecommendedDingque(round.seats[0].hand));
          return;
        }
        if (round.phase === 'player_discard' || round.phase === 'claim_prompt') {
          round.autoTimer -= dt;
          if (round.autoTimer <= 0) {
            const me = round.seats[0];
            if (round.phase === 'player_discard') {
              if (mj.canHu(me.hand, round.wildId, me.dingque, { rulesetId: round.ruleset, melds: me.melds, discardedHun: me.discardedHun })) {
                executeHumanHu(true);
                return;
              }
              const spKongs = mj.getSpecialKongOptions(me.hand, round.ruleset, {
          isOpeningTurn: (me.drawCount || 0) <= 1,
          wildId: round.wildId
        });
              if (spKongs.length > 0) {
                executeSpecialKong(spKongs[0]);
                return;
              }
              const kongTile = getConcealedKongTile(me.hand, round.wildId);
              if (kongTile >= 0) {
                executeConcealedKong(kongTile);
                return;
              }
              const dId = mj.chooseAIDiscard(me.hand, me.melds, round.wildId, round.ruleset, me.dingque);
              const idx = me.hand.indexOf(dId);
              discardTile(0, idx >= 0 ? idx : me.hand.length - 1);
              return;
            } else if (round.phase === 'claim_prompt') {
              if (round.claimOptions.canHu) executeHumanHu(false);
              else if (round.claimOptions.canKong) executeHumanPongOrKong(true);
              else if (round.claimOptions.canPong) executeHumanPongOrKong(false);
              else if (round.claimOptions.chiOptions && round.claimOptions.chiOptions.length > 0 && !mj.hasOpenDoor(me.melds)) {
                executeHumanChi(round.claimOptions.chiOptions[0]);
              } else {
                const nxt = nextActiveSeat(round.lastDiscard.fromSeat);
                round.turn = nxt;
                drawForSeat(nxt);
              }
              return;
            }
          }
        }
      }

      // AI 回合
      if (round.phase === 'ai_think') {
        round.aiTimer -= dt;
        if (round.aiTimer <= 0) {
          const ai = round.seats[round.turn];
          if (mj.canHu(ai.hand, round.wildId, ai.dingque, { rulesetId: round.ruleset, melds: ai.melds, discardedHun: ai.discardedHun })) {
            recordWinnerAndCheckEnd(ai, ai.hand, ai.melds, true, 2);
            return;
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
      const skin = render.drawTableBg(ctx, W, H, save.skin);

      if (screen === 'menu') {
        drawMenu(skin);
      } else if (screen === 'duo_lobby') {
        drawDuoLobby(skin);
      } else {
        drawGameTable(skin);
        if (round && round.phase === 'dingque') drawDingqueOverlay();
        if (round && round.hotseat && round.handoffTarget >= 0 && screen === 'playing') drawHandoffOverlay();
        if (screen === 'round_end') drawRoundEndModal(skin);
        if (screen === 'match_end') drawMatchEndModal();
      }

      if (showRulesModal) drawRulesModal();

      for (const p of particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    function drawMenu(skin) {
      const barRight = hasCapsule ? capsuleSafeRight : W - 20;
      const barW = barRight - 20;
      render.fillRR(ctx, 20, 14, barW, 44, 16, 'rgba(15, 23, 42, 0.76)', 'rgba(255,255,255,0.18)', 1.2);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fde68a';
      ctx.font = '800 17px sans-serif';
      ctx.fillText('🀄 饭饭碰碰屋', 36, 36);

      // 规则说明按钮（避开微信右上角胶囊）
      const rulesBtnW = 84;
      const rulesBtnX = barRight - rulesBtnW - 10;
      render.fillRR(ctx, rulesBtnX, 22, rulesBtnW, 28, 12, '#38bdf8', '#bae6fd', 1);
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('📖 规则说明', rulesBtnX + rulesBtnW / 2, 36.5);
      buttons.push({
        x: rulesBtnX,
        y: 22,
        w: rulesBtnW,
        h: 28,
        onTap: () => { audio.button(); showRulesModal = true; rulesTab = save.ruleset; }
      });

      // 音效开关按钮
      const soundBtnW = 36;
      const soundBtnX = rulesBtnX - soundBtnW - 8;
      render.fillRR(ctx, soundBtnX, 22, soundBtnW, 28, 12, save.muted ? 'rgba(71, 85, 105, 0.85)' : 'rgba(16, 185, 129, 0.85)', 'rgba(255,255,255,0.28)', 1);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 13px sans-serif';
      ctx.fillText(save.muted ? '🔇' : '🔊', soundBtnX + soundBtnW / 2, 36.5);
      buttons.push({ x: soundBtnX, y: 22, w: soundBtnW, h: 28, onTap: toggleSound });

      ctx.textAlign = 'right';
      ctx.fillStyle = '#fcd34d';
      ctx.font = '700 12.5px sans-serif';
      ctx.fillText(`🪙 ${save.beans}   ⭐ ${save.stars}   🏆 ${save.wins}`, soundBtnX - 14, 36);

      // 展示写实 3D 万/一筒大饼/锦羽幺鸡/雕花八条/發 5张招牌麻将
      [0, 9, 18, 25, 32].forEach((tid, idx) => {
        render.drawTile(ctx, tid, W / 2 - 162 + idx * 67, 60, 56, 78, {
          lipColor: skin.tileLip
        });
      });

      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 22px sans-serif';
      ctx.fillText('选择地方玩法 · 轻松搓一局', W / 2, 158);

      // 4大地方玩法选择卡片（单排4列自适应）
      const ruleKeys = ['shenyang', 'liaoyang', 'jiajiawan', 'sichuan'];
      const rCardW = 216;
      const rGap = 12;
      const rStartX = (W - (rCardW * 4 + rGap * 3)) / 2;

      ruleKeys.forEach((rk, i) => {
        const cfg = mj.RULESETS[rk];
        const cx = rStartX + i * (rCardW + rGap);
        const cy = 176;
        const selected = save.ruleset === rk;
        render.fillRR(
          ctx,
          cx,
          cy,
          rCardW,
          106,
          15,
          selected ? 'rgba(30, 41, 59, 0.94)' : 'rgba(15, 23, 42, 0.72)',
          selected ? '#fde047' : 'rgba(255,255,255,0.2)',
          selected ? 2.4 : 1.2
        );
        ctx.textAlign = 'left';
        ctx.fillStyle = selected ? '#fde047' : '#f8fafc';
        ctx.font = '800 15px sans-serif';
        ctx.fillText(`${selected ? '✅ ' : ''}${cfg.name}`, cx + 12, cy + 22);

        ctx.fillStyle = '#7dd3fc';
        ctx.font = '700 10.5px sans-serif';
        ctx.fillText(cfg.tag, cx + 12, cy + 42);

        ctx.fillStyle = '#cbd5e1';
        ctx.font = '500 10.5px sans-serif';
        const line1 = cfg.desc.slice(0, 18);
        const line2 = cfg.desc.slice(18, 36);
        const line3 = cfg.desc.slice(36, 54);
        ctx.fillText(line1, cx + 12, cy + 62);
        ctx.fillText(line2, cx + 12, cy + 78);
        if (line3) ctx.fillText(line3, cx + 12, cy + 94);

        buttons.push({
          x: cx,
          y: cy,
          w: rCardW,
          h: 106,
          onTap: () => {
            save.ruleset = rk;
            audio.tileTap();
            persist();
          }
        });
      });

      // 固定开局局数选择栏
      const roundBarY = 296;
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 13px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('🎯 房间局数：', W / 2 - 148, roundBarY + 16);

      const roundLabels = { 1: '1局 (速战)', 4: '4局 (一圈)', 8: '8局 (畅玩)', 12: '12局 (尽兴)' };
      ROUND_OPTIONS.forEach((rc, idx) => {
        const bx = W / 2 - 138 + idx * 102;
        const active = save.matchRounds === rc;
        render.fillRR(ctx, bx, roundBarY, 94, 32, 11, active ? '#38bdf8' : 'rgba(15, 23, 42, 0.76)', active ? '#ffffff' : 'rgba(255,255,255,0.22)', 1.3);
        ctx.fillStyle = active ? '#0f172a' : '#f8fafc';
        ctx.font = '700 11.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(roundLabels[rc], bx + 47, roundBarY + 16.5);
        buttons.push({
          x: bx,
          y: roundBarY,
          w: 94,
          h: 32,
          onTap: () => {
            save.matchRounds = rc;
            audio.tileTap();
            persist();
          }
        });
      });

      // 2个开局模式按钮
      const modes = [
        { id: 'duo', label: `💞 1v1 邀请好友 (${save.matchRounds}局)`, col: '#ec4899', x: W / 2 - 246, w: 230 },
        { id: 'quad', label: `🏠 四人欢聚桌 (开 ${save.matchRounds} 局)`, col: '#f59e0b', x: W / 2 + 16, w: 230 }
      ];
      modes.forEach((m) => {
        render.fillRR(ctx, m.x, 342, m.w, 50, 20, m.col, '#ffffff', 1.6);
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 14.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(m.label, m.x + m.w / 2, 367.5);
        buttons.push({
          x: m.x,
          y: 342,
          w: m.w,
          h: 50,
          onTap: () => {
            if (m.id === 'duo') {
              audio.button();
              openDuoLobby();
            } else {
              audio.pong();
              startMatch('quad', { totalRounds: save.matchRounds });
            }
          }
        });
      });

      // 桌面皮肤切换
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '600 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🏡 包厢主题：', W / 2 - 205, 430);

      render.TABLE_SKINS.forEach((sk, idx) => {
        const bx = W / 2 - 130 + idx * 126;
        const active = save.skin === sk.id;
        render.fillRR(ctx, bx, 413, 116, 34, 12, active ? '#fde047' : 'rgba(15, 23, 42, 0.72)', active ? '#ffffff' : 'rgba(255,255,255,0.2)', 1.4);
        ctx.fillStyle = active ? '#0f172a' : '#f8fafc';
        ctx.font = '700 12px sans-serif';
        ctx.fillText(sk.name, bx + 58, 430.5);
        buttons.push({
          x: bx,
          y: 413,
          w: 116,
          h: 34,
          onTap: () => { save.skin = sk.id; audio.tileTap(); persist(); }
        });
      });
    }

    function drawDuoLobby() {
      if (!inviteRoom) openDuoLobby();
      const cfg = mj.RULESETS[save.ruleset];

      // 左上角：返回大厅 + 音效开关（始终避开微信右上角胶囊）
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
        onTap: () => { audio.button(); screen = 'menu'; }
      });

      render.fillRR(ctx, 118, 16, 38, 34, 12, save.muted ? 'rgba(71, 85, 105, 0.85)' : 'rgba(16, 185, 129, 0.85)', 'rgba(255,255,255,0.28)', 1.2);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 14px sans-serif';
      ctx.fillText(save.muted ? '🔇' : '🔊', 137, 33.5);
      buttons.push({ x: 118, y: 16, w: 38, h: 34, onTap: toggleSound });

      // 房间主面板
      const pw = 760;
      const ph = 424;
      const px = (W - pw) / 2;
      const py = 68;
      render.fillRR(ctx, px, py, pw, ph, 22, 'rgba(15, 23, 42, 0.88)', 'rgba(244, 114, 182, 0.65)', 1.8);

      // 标题 & 房间号条
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fbcfe8';
      ctx.font = '800 20px sans-serif';
      ctx.fillText(`💞 1v1 好友约战房 · 房间号 #${inviteRoom.code}`, px + 26, py + 34);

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
            inviteRoom.code = cleaned;
            inviteRoom.isHost = false;
            inviteRoom.friendJoined = true;
            inviteRoom.friendProfile = { name: '微信好友', avatar: '🐼' };
            audio.join();
            setRoomToast(`🎉 已加入房间 #${cleaned}，双方就绪可以开局！`);
          });
        }
      });

      // 玩法 + 局数快速切换栏（同排展示）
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
        buttons.push({
          x: rx,
          y: py + 61,
          w: 88,
          h: 30,
          onTap: () => {
            save.ruleset = rk;
            audio.tileTap();
            persist();
          }
        });
      });

      ctx.textAlign = 'left';
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '600 12px sans-serif';
      ctx.fillText('局数：', px + 458, py + 76);

      ROUND_OPTIONS.forEach((rc, idx) => {
        const bx = px + 500 + idx * 59;
        const active = save.matchRounds === rc;
        render.fillRR(ctx, bx, py + 61, 53, 30, 10, active ? '#38bdf8' : 'rgba(30, 41, 59, 0.9)', active ? '#ffffff' : 'rgba(255,255,255,0.2)', 1.2);
        ctx.textAlign = 'center';
        ctx.fillStyle = active ? '#0f172a' : '#e2e8f0';
        ctx.font = '700 11px sans-serif';
        ctx.fillText(`${rc}局`, bx + 26.5, py + 76.5);
        buttons.push({
          x: bx,
          y: py + 61,
          w: 53,
          h: 30,
          onTap: () => {
            save.matchRounds = rc;
            audio.tileTap();
            persist();
          }
        });
      });

      // 双人席位卡片
      const cardW = 286;
      const cardH = 166;
      const cardY = py + 112;
      const leftCardX = px + 46;
      const rightCardX = px + pw - 46 - cardW;

      // 左侧：自己
      render.fillRR(ctx, leftCardX, cardY, cardW, cardH, 18, 'rgba(30, 41, 59, 0.92)', '#fde047', 1.8);
      ctx.textAlign = 'center';
      ctx.font = '42px sans-serif';
      ctx.fillText('🦊', leftCardX + cardW / 2, cardY + 52);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 17px sans-serif';
      ctx.fillText(`你（${inviteRoom.isHost ? '房主' : '受邀好友'}）`, leftCardX + cardW / 2, cardY + 98);
      render.fillRR(ctx, leftCardX + 86, cardY + 120, 114, 28, 12, 'rgba(16, 185, 129, 0.25)', '#34d399', 1.2);
      ctx.fillStyle = '#6ee7b7';
      ctx.font = '700 12px sans-serif';
      ctx.fillText('✅ 已准备就绪', leftCardX + cardW / 2, cardY + 134.5);

      // 中间 VS 徽章
      render.fillRR(ctx, W / 2 - 28, cardY + 58, 56, 48, 16, '#ec4899', '#fbcfe8', 1.6);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 18px sans-serif';
      ctx.fillText('VS', W / 2, cardY + 83);

      // 右侧：好友位
      if (inviteRoom.friendJoined) {
        render.fillRR(ctx, rightCardX, cardY, cardW, cardH, 18, 'rgba(30, 41, 59, 0.92)', '#34d399', 1.8);
        ctx.font = '42px sans-serif';
        ctx.fillText(inviteRoom.friendProfile.avatar, rightCardX + cardW / 2, cardY + 52);
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 17px sans-serif';
        ctx.fillText(inviteRoom.friendProfile.name, rightCardX + cardW / 2, cardY + 98);
        render.fillRR(ctx, rightCardX + 86, cardY + 120, 114, 28, 12, 'rgba(16, 185, 129, 0.25)', '#34d399', 1.2);
        ctx.fillStyle = '#6ee7b7';
        ctx.font = '700 12px sans-serif';
        ctx.fillText('✅ 好友已入座', rightCardX + cardW / 2, cardY + 134.5);
      } else {
        render.fillRR(ctx, rightCardX, cardY, cardW, cardH, 18, 'rgba(30, 41, 59, 0.56)', '#f472b6', 1.6);
        ctx.font = '38px sans-serif';
        ctx.fillText(inviteRoom.inviteSent ? '⏳' : '💌', rightCardX + cardW / 2, cardY + 50);
        ctx.fillStyle = '#fbcfe8';
        ctx.font = '800 16px sans-serif';
        ctx.fillText(inviteRoom.inviteSent ? '邀请已发出 · 等待好友入座' : '空位 · 等待邀请好友', rightCardX + cardW / 2, cardY + 96);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '500 12px sans-serif';
        ctx.fillText('点击此处或下方绿色按钮转发给微信好友', rightCardX + cardW / 2, cardY + 128);
        buttons.push({
          x: rightCardX,
          y: cardY,
          w: cardW,
          h: cardH,
          onTap: triggerWeChatInvite
        });
      }

      // 提示气泡
      const tipText = inviteRoom.toastTimer > 0 && inviteRoom.toast
        ? inviteRoom.toast
        : `💡 ${cfg.name} 1v1 极速局 · 转发微信邀请卡给好友，点开卡片即可自动进入房间 #${inviteRoom.code}`;
      render.fillRR(ctx, px + 46, py + 294, pw - 92, 32, 12, 'rgba(15, 23, 42, 0.78)', inviteRoom.toastTimer > 0 ? '#fde047' : 'rgba(255,255,255,0.16)', 1.2);
      ctx.fillStyle = inviteRoom.toastTimer > 0 ? '#fde68a' : '#cbd5e1';
      ctx.font = '600 12px sans-serif';
      ctx.fillText(tipText, W / 2, py + 310.5);

      // 底部操作按钮：邀请微信好友 + 同屏 1v1 双人测试 + AI 陪练/开局
      const btnY = py + 344;
      const lobbyBtns = [
        {
          label: '📤 邀请微信好友',
          bg: '#07c160',
          stroke: '#bbf7d0',
          fg: '#ffffff',
          w: 196,
          onTap: triggerWeChatInvite
        },
        {
          label: `🤝 同屏 1v1 (${save.matchRounds}局)`,
          bg: '#ec4899',
          stroke: '#fbcfe8',
          fg: '#ffffff',
          w: 214,
          onTap: () => startMatch('duo', { hotseat: true, roomCode: inviteRoom.code, totalRounds: save.matchRounds })
        },
        inviteRoom.friendJoined
          ? {
              label: `▶ 开始 ${save.matchRounds} 局对局`,
              bg: '#f59e0b',
              stroke: '#fef08a',
              fg: '#0f172a',
              w: 186,
              onTap: () => startMatch('duo', { opponent: inviteRoom.friendProfile, roomCode: inviteRoom.code, totalRounds: save.matchRounds })
            }
          : {
              label: `🤖 AI 陪练 (${save.matchRounds}局)`,
              bg: 'rgba(51, 65, 85, 0.92)',
              stroke: '#94a3b8',
              fg: '#f8fafc',
              w: 182,
              onTap: () => startMatch('duo', { roomCode: inviteRoom.code, totalRounds: save.matchRounds })
            }
      ];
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
      const viewIdx = round.hotseat ? round.viewSeat : 0;
      const me = round.seats[viewIdx];
      const cfg = mj.RULESETS[round.ruleset];

      // 左上角：返回大厅按钮（独立放左上角，彻底避开微信右上角胶囊按钮！）
      render.fillRR(ctx, 12, 10, 62, 34, 11, 'rgba(15, 23, 42, 0.86)', 'rgba(255,255,255,0.32)', 1.2);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fde68a';
      ctx.font = '700 12px sans-serif';
      ctx.fillText('☰ 大厅', 43, 27.5);
      buttons.push({
        x: 12,
        y: 10,
        w: 62,
        h: 34,
        onTap: () => { audio.button(); screen = 'menu'; }
      });

      // 左上状态栏（当前第几局 + 玩法 + 余牌，双行清晰显示）
      render.fillRR(ctx, 80, 9, 138, 36, 11, 'rgba(15, 23, 42, 0.84)', 'rgba(255,255,255,0.2)', 1);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const curR = match ? match.currentRound : 1;
      const totR = match ? match.totalRounds : 1;
      const shortName = round.ruleset === 'jiajiawan' ? '贾家湾' : cfg.name.slice(0, 2);
      ctx.fillStyle = '#fde047';
      ctx.font = '800 10.5px sans-serif';
      ctx.fillText(`第 ${curR}/${totR} 局 · ${shortName}`, 149, 19);

      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 10.5px sans-serif';
      if (round.ruleset === 'liaoyang') {
        ctx.fillText(`余 ${round.wall.length} 张 (${round.wallLimit}黄)`, 149, 34.5);
      } else {
        ctx.fillText(`余 ${round.wall.length} 张`, 149, 34.5);
      }

      // 独立醒目赖子（混牌）大牌展示框：大尺寸无角标遮挡，配牌名文字一眼看清
      if (round.wildId >= 0) {
        const wxBox = 224;
        const wyBox = 8;
        const wwBox = 110;
        const whBox = 68;
        render.fillRR(ctx, wxBox, wyBox, wwBox, whBox, 13, 'rgba(15, 23, 42, 0.9)', '#f59e0b', 1.8);
        render.fillRR(ctx, wxBox + 7, wyBox + 9, 48, 20, 7, '#f59e0b');
        ctx.textAlign = 'center';
        ctx.fillStyle = '#0f172a';
        ctx.font = '800 11px sans-serif';
        ctx.fillText('赖子·混', wxBox + 31, wyBox + 19.5);

        ctx.fillStyle = '#fef08a';
        ctx.font = '800 13.5px sans-serif';
        ctx.fillText(mj.getTileName(round.wildId), wxBox + 31, wyBox + 49);

        render.drawTile(ctx, round.wildId, wxBox + 60, wyBox + 5, 42, 58, {
          isWild: true,
          showWildBadge: false,
          lipColor: skin.tileLip
        });
      }

      // 沈阳/辽阳/贾家湾胡牌门槛实时状态条 + 辽阳鸡枪提示（位于左上栏正下方，不与赖子框重叠）
      const ruleStatus = mj.getRuleStatus(me.hand, me.melds, round.ruleset, { discardedHun: me.discardedHun, wildId: round.wildId });
      if (ruleStatus.length > 0) {
        let sx = 12;
        let sy = 50;
        ruleStatus.forEach((st) => {
          const text = `${st.label}${st.ok ? '✓' : '·'}`;
          const pw = st.label.length * 11 + 18;
          if (round.wildId >= 0 && sx + pw > 220) {
            sx = 12;
            sy += 25;
          }
          const bg = st.ok ? 'rgba(16, 185, 129, 0.28)' : 'rgba(15, 23, 42, 0.72)';
          const border = st.ok ? '#34d399' : 'rgba(148, 163, 184, 0.35)';
          render.fillRR(ctx, sx, sy, pw, 21, 8, bg, border, 1);
          ctx.textAlign = 'center';
          ctx.fillStyle = st.ok ? '#a7f3d0' : '#94a3b8';
          ctx.font = '700 10.5px sans-serif';
          ctx.fillText(text, sx + pw / 2, sy + 11);
          sx += pw + 4;
        });
        if (round.ruleset === 'liaoyang' && round.jiQiangTiles.length === 2) {
          const jqText = `鸡枪:${mj.getTileName(round.jiQiangTiles[0])}/${mj.getTileName(round.jiQiangTiles[1])}`;
          const jw = 98;
          if (round.wildId >= 0 && sx + jw > 220) {
            sx = 12;
            sy += 25;
          }
          render.fillRR(ctx, sx, sy, jw, 21, 8, 'rgba(225, 29, 72, 0.28)', '#fb7185', 1);
          ctx.textAlign = 'center';
          ctx.fillStyle = '#fecdd3';
          ctx.font = '700 10px sans-serif';
          ctx.fillText(jqText, sx + jw / 2, sy + 11);
        }
      }

      // 右侧操作栏（托管 + 音效 + 规则 + 重开；微信环境下自动下移至胶囊下方，永不遮挡）
      const topBtns = [
        {
          label: round.autoPlay ? '🤖托管中' : '🤖托管',
          w: 66,
          bg: round.autoPlay ? '#10b981' : 'rgba(15, 23, 42, 0.78)',
          onTap: () => {
            round.autoPlay = !round.autoPlay;
            round.autoTimer = 0.25;
            audio.button();
          }
        },
        {
          label: save.muted ? '🔇' : '🔊',
          w: 34,
          bg: save.muted ? 'rgba(71, 85, 105, 0.85)' : 'rgba(16, 185, 129, 0.78)',
          onTap: toggleSound
        },
        { label: '📖规则', w: 56, bg: 'rgba(15, 23, 42, 0.78)', onTap: () => { audio.button(); showRulesModal = true; rulesTab = round.ruleset; } },
        {
          label: '↺重开',
          w: 56,
          bg: 'rgba(15, 23, 42, 0.78)',
          onTap: () => {
            audio.button();
            startMatch(mode, {
              opponent: round.opponentProfile,
              roomCode: round.roomCode,
              hotseat: round.hotseat,
              totalRounds: match ? match.totalRounds : save.matchRounds
            });
          }
        }
      ];
      let rx = W - 14;
      const topBtnY = capsuleSafeTopY;
      for (let i = topBtns.length - 1; i >= 0; i--) {
        const b = topBtns[i];
        rx -= b.w;
        render.fillRR(ctx, rx, topBtnY, b.w, 32, 10, b.bg, 'rgba(255,255,255,0.22)', 1);
        ctx.fillStyle = '#f8fafc';
        ctx.font = '700 11.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(b.label, rx + b.w / 2, topBtnY + 16.5);
        buttons.push({ x: rx, y: topBtnY, w: b.w, h: 32, onTap: b.onTap });
        rx -= 6;
      }

      // 座位头像与手牌背面（右移避开左上赖子大牌框）
      if (mode === 'duo') {
        const topIdx = 1 - viewIdx;
        const topSeat = round.seats[topIdx];
        render.drawSeatAvatar(ctx, topSeat, 382, 34, round.turn === topIdx);
        for (let i = 0; i < topSeat.hand.length; i++) {
          render.drawTileBack(ctx, 426 + i * 21, 18, 19, 28, skin.tileBack);
        }
      } else {
        const topSeat = round.seats[2];
        render.drawSeatAvatar(ctx, topSeat, 382, 34, round.turn === 2);
        for (let i = 0; i < topSeat.hand.length; i++) {
          render.drawTileBack(ctx, 426 + i * 20, 19, 18, 26, skin.tileBack);
        }

        const rightSeat = round.seats[1];
        render.drawSeatAvatar(ctx, rightSeat, W - 54, 130, round.turn === 1);
        for (let i = 0; i < rightSeat.hand.length; i++) {
          render.drawTileBack(ctx, W - 78, 162 + i * 15, 26, 14, skin.tileBack);
        }

        const leftSeat = round.seats[3];
        render.drawSeatAvatar(ctx, leftSeat, 52, 130, round.turn === 3);
        for (let i = 0; i < leftSeat.hand.length; i++) {
          render.drawTileBack(ctx, 36, 162 + i * 15, 26, 14, skin.tileBack);
        }
      }

      // 中央弃牌池（放大至 44 x 60，13列×3行，牌面清晰好认）
      const allDiscards = [];
      round.seats.forEach((s) => {
        s.discards.forEach((tid, idx) => {
          allDiscards.push({ tid, isLatest: round.lastDiscard && round.lastDiscard.fromSeat === s.idx && idx === s.discards.length - 1 });
        });
      });

      const riverCols = 13;
      const riverCellW = 46;
      const riverCellH = 62;
      const riverW = riverCols * riverCellW;
      const riverX = (W - riverW) / 2;
      const riverY = 108;
      render.fillRR(ctx, riverX - 10, riverY - 6, riverW + 20, riverCellH * 3 + 12, 16, 'rgba(0, 0, 0, 0.24)', 'rgba(255,255,255,0.1)', 1);
      allDiscards.slice(-39).forEach((item, idx) => {
        const r = Math.floor(idx / riverCols);
        const c = idx % riverCols;
        render.drawTile(ctx, item.tid, riverX + c * riverCellW + 1, riverY + r * riverCellH, 44, 60, {
          isWild: round.wildId >= 0 && item.tid === round.wildId,
          jiQiangBadge: getJiQiangBadge(item.tid),
          highlight: item.isLatest,
          small: true,
          lipColor: skin.tileLip,
          wildBadge: '混'
        });
      });

      if (round.bannerTimer > 0) {
        render.fillRR(ctx, W / 2 - 235, 77, 490, 25, 12, 'rgba(15, 23, 42, 0.92)', '#fde047', 1.3);
        ctx.fillStyle = '#fde68a';
        ctx.font = '700 11.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(round.bannerText, W / 2 + 10, 90);
      }

      // 自己头像上移至手牌左上方，把整个底部横向空间全部留给大尺寸副露与手牌！
      render.drawSeatAvatar(ctx, me, 52, H - 130, round.turn === viewIdx);
      const totalMeldTiles = me.melds.reduce((acc, m) => acc + ((m.tiles && m.tiles.length) || m.count || 3), 0);
      const meldTileW = totalMeldTiles > 12 ? 36 : 42;
      const meldTileH = Math.round(meldTileW * 1.42);
      let meldX = 16;
      me.melds.forEach((m) => {
        const tiles = (m.tiles && m.tiles.length > 0) ? m.tiles : new Array(m.count || 3).fill(m.tile);
        tiles.forEach((tid, k) => {
          render.drawTile(ctx, tid, meldX + k * (meldTileW + 1), H - meldTileH - 10, meldTileW, meldTileH, {
            small: true,
            jiQiangBadge: getJiQiangBadge(tid),
            lipColor: skin.tileLip
          });
        });
        meldX += tiles.length * (meldTileW + 1) + 10;
      });

      // 自己手牌（大幅放大至 62 x 88，占据全宽清晰醒目）
      const leftBound = me.melds.length > 0 ? meldX + 4 : 16;
      const availHandW = W - 16 - leftBound;
      const maxTileW = me.hand.length > 0
        ? Math.floor((availHandW - 14) / me.hand.length) - 2
        : 62;
      const tileW = Math.max(46, Math.min(62, maxTileW));
      const tileH = Math.round(tileW * 1.42);
      const handTotalW = me.hand.length * (tileW + 2) + 12;
      const handStartX = Math.max(leftBound, Math.round(leftBound + (availHandW - handTotalW) / 2));
      const handY = H - tileH - 8;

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
                discardTile(viewIdx, idx);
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

      // 听牌 + 实时番数预览条（大号 30 x 42 听牌预览）
      let tingDetails = [];
      let tingLabel = '';
      const tingExtra = { discardedHun: me.discardedHun, jiQiangTiles: round.jiQiangTiles };
      if (round.phase === 'player_discard' && round.selectedTileIdx >= 0) {
        const preview = [...me.hand];
        preview.splice(round.selectedTileIdx, 1);
        tingDetails = mj.getTingDetails(preview, me.melds, round.wildId, round.ruleset, me.dingque, tingExtra);
        tingLabel = '打出可听：';
      } else if (me.hand.length % 3 === 1) {
        tingDetails = mj.getTingDetails(me.hand, me.melds, round.wildId, round.ruleset, me.dingque, tingExtra);
        tingLabel = '已听牌：';
      }

      if (tingDetails.length > 0) {
        const showList = tingDetails.slice(0, 5);
        const barW = 96 + showList.length * 84;
        const bx = W / 2 - barW / 2;
        const by = handY - 66;
        render.fillRR(ctx, bx, by, barW, 56, 14, 'rgba(15, 23, 42, 0.94)', '#38bdf8', 1.6);
        ctx.fillStyle = '#bae6fd';
        ctx.font = '700 12.5px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(tingLabel, bx + 12, by + 28.5);

        showList.forEach((td, i) => {
          const ix = bx + 84 + i * 84;
          render.drawTile(ctx, td.tileId, ix, by + 3, 36, 50, { small: true, lipColor: skin.tileLip });
          ctx.fillStyle = '#fde047';
          ctx.font = '800 12px sans-serif';
          ctx.fillText(`${td.fan}番`, ix + 40, by + 19);
          ctx.fillStyle = '#94a3b8';
          ctx.font = '600 10.5px sans-serif';
          ctx.fillText(`×${td.mult}`, ix + 40, by + 37);
        });
      }

      // 动作按钮区（自摸胡 / 旋风杠 / 喜杠 / 暗杠 / 吃碰杠胡过）
      const actionY = tingDetails.length > 0 ? handY - 114 : handY - 54;
      if (round.phase === 'player_discard' && !round.autoPlay) {
        const canSelfHu = Boolean(mj.canHu(me.hand, round.wildId, me.dingque, {
          rulesetId: round.ruleset,
          melds: me.melds,
          discardedHun: me.discardedHun
        }));
        const actBtns = [];

        if (canSelfHu) {
          actBtns.push({ label: '🎉 自摸胡牌!', col: '#f59e0b', w: 128, onTap: () => executeHumanHu(true) });
        }

        const spKongs = mj.getSpecialKongOptions(me.hand, round.ruleset, {
          isOpeningTurn: (me.drawCount || 0) <= 1,
          wildId: round.wildId
        });
        spKongs.forEach((opt) => {
          actBtns.push({ label: opt.label, col: '#7c3aed', w: 112, onTap: () => executeSpecialKong(opt) });
        });

        const kongTile = getConcealedKongTile(me.hand, round.wildId);
        if (kongTile >= 0) {
          actBtns.push({ label: `⚡ 暗杠 ${mj.getTileName(kongTile)}`, col: '#8b5cf6', w: 128, onTap: () => executeConcealedKong(kongTile) });
        }

        if (actBtns.length > 0) {
          const totalW = actBtns.reduce((acc, b) => acc + b.w, 0) + (actBtns.length - 1) * 10;
          let ax = W / 2 - totalW / 2;
          actBtns.forEach((ab) => {
            render.fillRR(ctx, ax, actionY, ab.w, 40, 18, ab.col, '#ffffff', 1.8);
            ctx.fillStyle = '#ffffff';
            ctx.font = '800 13.5px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(ab.label, ax + ab.w / 2, actionY + 20.5);
            buttons.push({ x: ax, y: actionY, w: ab.w, h: 40, onTap: ab.onTap });
            ax += ab.w + 10;
          });
        }
      } else if (round.phase === 'claim_prompt' && !round.autoPlay) {
        const opts = [];
        if (round.claimOptions.canHu) opts.push({ label: '🎉 胡牌!', col: '#f59e0b', w: 94, onTap: () => executeHumanHu(false) });
        if (round.claimOptions.canKong) opts.push({ label: '⚡ 明杠', col: '#8b5cf6', w: 88, onTap: () => executeHumanPongOrKong(true) });
        if (round.claimOptions.canPong) opts.push({ label: '✨ 碰', col: '#10b981', w: 78, onTap: () => executeHumanPongOrKong(false) });
        if (round.claimOptions.chiOptions && round.claimOptions.chiOptions.length > 0) {
          round.claimOptions.chiOptions.slice(0, 2).forEach((co) => {
            const label = round.claimOptions.chiOptions.length === 1
              ? '🍃 吃'
              : `🍃 吃${(co.tiles[0] % 9) + 1}${(co.tiles[1] % 9) + 1}${(co.tiles[2] % 9) + 1}`;
            opts.push({ label, col: '#0ea5e9', w: round.claimOptions.chiOptions.length === 1 ? 78 : 96, onTap: () => executeHumanChi(co) });
          });
        }
        opts.push({
          label: '过',
          col: '#475569',
          w: 72,
          onTap: () => {
            audio.button();
            const nxt = nextActiveSeat(round.lastDiscard.fromSeat);
            round.turn = nxt;
            drawForSeat(nxt);
          }
        });
        const totalW = opts.reduce((acc, o) => acc + o.w, 0) + (opts.length - 1) * 10;
        let ox = W / 2 - totalW / 2;
        opts.forEach((o) => {
          render.fillRR(ctx, ox, actionY, o.w, 40, 16, o.col, '#ffffff', 1.6);
          ctx.fillStyle = '#ffffff';
          ctx.font = '800 13.5px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(o.label, ox + o.w / 2, actionY + 20.5);
          buttons.push({ x: ox, y: actionY, w: o.w, h: 40, onTap: o.onTap });
          ox += o.w + 10;
        });
      }

      // 桌边社交互动表情按钮（移至右侧竖排，把完整底栏空间让给大号手牌）
      const emotes = [
        { icon: '🌹', msg: '🌹 送你玫瑰!', reply: '谢谢亲爱的~ ❤️' },
        { icon: '🧧', msg: '🧧 吸口欧气!', reply: '欧气分你一半!' },
        { icon: '🍅', msg: '🍅 接我一招!', reply: '哼，这把必胡!' },
        { icon: '❤️', msg: '❤️ 比心心~', reply: '爱你哟~ ✨' }
      ];
      emotes.forEach((em, idx) => {
        const ex = W - 40;
        const ey = 224 + idx * 36;
        render.fillRR(ctx, ex, ey, 34, 30, 10, 'rgba(15, 23, 42, 0.78)', 'rgba(255,255,255,0.22)', 1);
        ctx.font = '15px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(em.icon, ex + 17, ey + 15.5);
        buttons.push({
          x: ex,
          y: ey,
          w: 34,
          h: 30,
          onTap: () => {
            audio.emote();
            setBubble(me, em.msg);
            const partner = round.seats[mode === 'duo' ? 1 : 2];
            if (partner) setBubble(partner, em.reply);
            spawnBurst(W / 2, 70, '#f472b6', 10);
          }
        });
      });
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
      ctx.fillStyle = 'rgba(5, 10, 20, 0.78)';
      ctx.fillRect(0, 0, W, H);

      const mw = 620;
      const mh = 360;
      const mx = (W - mw) / 2;
      const my = (H - mh) / 2;
      render.fillRR(ctx, mx, my, mw, mh, 22, 'rgba(15, 23, 42, 0.98)', '#38bdf8', 2);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#fde68a';
      ctx.font = '800 18px sans-serif';
      ctx.fillText('📖 麻将玩法与算番规则说明', mx + 24, my + 32);

      // 关闭按钮
      render.fillRR(ctx, mx + mw - 76, my + 18, 54, 28, 10, '#475569');
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('关闭', mx + mw - 49, my + 32.5);
      buttons.push({ x: mx + mw - 76, y: my + 18, w: 54, h: 28, onTap: () => { audio.button(); showRulesModal = false; } });

      // 4个玩法页签
      ['shenyang', 'liaoyang', 'jiajiawan', 'sichuan'].forEach((rk, i) => {
        const tx = mx + 24 + i * 118;
        const active = rulesTab === rk;
        render.fillRR(ctx, tx, my + 56, 110, 32, 12, active ? '#38bdf8' : '#1e293b');
        ctx.fillStyle = active ? '#0f172a' : '#e2e8f0';
        ctx.font = '700 12px sans-serif';
        ctx.fillText(mj.RULESETS[rk].name, tx + 55, my + 72.5);
        buttons.push({ x: tx, y: my + 56, w: 110, h: 32, onTap: () => { audio.button(); rulesTab = rk; } });
      });

      const cfg = mj.RULESETS[rulesTab];
      ctx.textAlign = 'left';
      ctx.fillStyle = '#7dd3fc';
      ctx.font = '700 13px sans-serif';
      ctx.fillText(`【${cfg.tag}】`, mx + 24, my + 114);

      cfg.rulesDetail.forEach((line, idx) => {
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '500 12.5px sans-serif';
        ctx.fillText(line, mx + 24, my + 144 + idx * 32);
      });

      ctx.fillStyle = '#fcd34d';
      ctx.font = '600 12px sans-serif';
      ctx.fillText('💡 小贴士：点击手牌即可实时预览【听牌 + 番数】；开启右上角【🤖托管】可由 AI 自动代打！', mx + 24, my + mh - 26);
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
      render.fillRR(ctx, mx, my, mw, mh, 22, 'rgba(15, 23, 42, 0.96)', '#fde047', 2);

      // 左上角局数进度标签
      render.fillRR(ctx, mx + 18, my + 16, 108, 26, 9, 'rgba(56, 189, 248, 0.2)', '#38bdf8', 1);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#7dd3fc';
      ctx.font = '700 11.5px sans-serif';
      ctx.fillText(`第 ${curR} / ${totR} 局结算`, mx + 72, my + 29.5);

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

      // 各玩家本局涨跌 & 累计输赢豆卡片栏
      const pCount = round.seats.length;
      const cardGap = 10;
      const cardW = Math.floor((mw - 48 - (pCount - 1) * cardGap) / pCount);
      const cardY = my + 236;
      round.seats.forEach((s, idx) => {
        const cx = mx + 24 + idx * (cardW + cardGap);
        const roundDelta = s.beans - (s.roundStartBeans !== undefined ? s.roundStartBeans : s.beans);
        const initB = (match && match.players[idx]) ? match.players[idx].initialBeans : s.roundStartBeans;
        const totalDelta = s.beans - (initB !== undefined ? initB : s.beans);
        render.fillRR(
          ctx,
          cx,
          cardY,
          cardW,
          72,
          12,
          'rgba(30, 41, 59, 0.88)',
          roundDelta > 0 ? '#34d399' : roundDelta < 0 ? '#fb7185' : 'rgba(148,163,184,0.3)',
          1.2
        );
        ctx.textAlign = 'center';
        ctx.fillStyle = '#f8fafc';
        ctx.font = '700 12px sans-serif';
        ctx.fillText(`${s.avatar} ${s.name}`, cx + cardW / 2, cardY + 17);

        ctx.fillStyle = roundDelta > 0 ? '#4ade80' : roundDelta < 0 ? '#fda4af' : '#cbd5e1';
        ctx.font = '800 13.5px sans-serif';
        const rdStr = roundDelta > 0 ? `+${roundDelta}` : String(roundDelta);
        ctx.fillText(`本局 ${rdStr}豆`, cx + cardW / 2, cardY + 38);

        const tdStr = totalDelta > 0 ? `+${totalDelta}` : String(totalDelta);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 10.5px sans-serif';
        ctx.fillText(`余${s.beans} (累计${tdStr})`, cx + cardW / 2, cardY + 58);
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
        endBtns.push({
          label: '📊 提前看总账',
          w: 138,
          bg: 'rgba(14, 165, 233, 0.25)',
          stroke: '#38bdf8',
          fg: '#bae6fd',
          onTap: () => { audio.button(); screen = 'match_end'; }
        });
        endBtns.push({
          label: `▶ 下一局 (${curR + 1}/${totR})`,
          w: 176,
          bg: '#f59e0b',
          stroke: '#fef08a',
          fg: '#0f172a',
          onTap: () => { audio.pong(); advanceNextRound(); }
        });
      } else {
        endBtns.push({
          label: `🏆 查看 ${totR} 局总账单`,
          w: 186,
          bg: '#f59e0b',
          stroke: '#fef08a',
          fg: '#0f172a',
          onTap: () => { audio.hu(); screen = 'match_end'; }
        });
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
              hotseat: round.hotseat,
              totalRounds: totR
            });
          }
        });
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
      render.fillRR(ctx, mx, my, mw, mh, 24, 'rgba(15, 23, 42, 0.98)', '#fde047', 2.2);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fde047';
      ctx.font = '900 23px sans-serif';
      ctx.fillText(`🏆 ${cfg.name} · ${doneR}局对战总结算账单`, W / 2, my + 36);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 12.5px sans-serif';
      ctx.fillText(`本场已完成 ${doneR}/${match.totalRounds} 局 · 各玩家累计输赢豆明细`, W / 2, my + 64);

      const ranked = [...match.players]
        .map((p) => ({ ...p, net: p.beans - p.initialBeans }))
        .sort((a, b) => b.net - a.net);
      const topNet = ranked[0] ? ranked[0].net : 0;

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
        ctx.font = '24px sans-serif';
        ctx.fillText(p.avatar, rx + 68, ry + rowH / 2);

        ctx.textAlign = 'left';
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 16px sans-serif';
        ctx.fillText(p.name, rx + 96, ry + rowH / 2 - 10);

        if (isBigWinner) {
          render.fillRR(ctx, rx + 158, ry + rowH / 2 - 20, 62, 20, 7, '#f59e0b');
          ctx.textAlign = 'center';
          ctx.fillStyle = '#0f172a';
          ctx.font = '800 10.5px sans-serif';
          ctx.fillText('👑 大赢家', rx + 189, ry + rowH / 2 - 9.5);
        }

        // 胡牌/自摸/点炮与豆数变化轨迹
        ctx.textAlign = 'left';
        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 11.5px sans-serif';
        ctx.fillText(
          `胡牌 ${p.wins} 局（自摸 ${p.selfDraws} · 点炮 ${p.chucks}）   |   初始 ${p.initialBeans} 豆 → 现存 ${p.beans} 豆`,
          rx + 96,
          ry + rowH / 2 + 13
        );

        // 右侧醒目总输赢豆
        const netStr = p.net > 0 ? `+${p.net} 豆` : p.net < 0 ? `${p.net} 豆` : '0 豆';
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
          onTap: () => { audio.button(); screen = 'menu'; }
        }
      ];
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
            hotseat: match.hotseat,
            totalRounds: match.totalRounds
          });
        }
      });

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

    platform.onTap((x, y) => {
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
