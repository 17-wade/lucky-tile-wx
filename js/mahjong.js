/**
 * 正宗地方麻将规则引擎：支持 万(0-8) / 筒(9-17) / 条(18-26) / 字(27-33)
 * 1. 沈阳麻将：136张无百搭，可吃/碰/杠/旋风杠/喜杠，胡牌需过四关（开门 + 三色全 + 带幺九 + 有叉），夹胡/飘胡/手把一
 * 2. 辽阳麻将：136张带混百搭，鸡牌加番(无枪)，点炮须开门/自摸站着提+1番，三色齐+带幺九(七对/飘胡例外)，胡后翻宝算宝分
 * 3. 贾家湾玩法：136张带混百搭，可吃碰杠开门(七对免)，仅清一色或三门全，独立杠分
 * 4. 四川麻将：108张无字牌，不可吃，开局定缺 + 血战到底 + 刮风下雨
 */
(function (root) {
  const TILES = [];
  const CN_NUMS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
  for (let i = 0; i < 9; i++) TILES.push({ id: i, suit: 'wan', num: i + 1, label: `${CN_NUMS[i]}万` });
  for (let i = 0; i < 9; i++) TILES.push({ id: 9 + i, suit: 'tong', num: i + 1, label: `${i + 1}筒` });
  for (let i = 0; i < 9; i++) TILES.push({ id: 18 + i, suit: 'tiao', num: i + 1, label: `${i + 1}条` });
  ['东', '南', '西', '北', '中', '发', '白'].forEach((ch, idx) => {
    TILES.push({ id: 27 + idx, suit: 'honor', num: idx + 1, label: ch });
  });

  const RULESETS = {
    shenyang: {
      id: 'shenyang',
      name: '沈阳麻将',
      tag: '可吃可杠 · 三色全/带幺九/开门',
      desc: '136张无百搭。可吃碰杠与旋风杠/喜杠；胡牌需开门+三色全+带幺九+有叉，夹胡飘胡高番！',
      rulesDetail: [
        '• 牌库与动作：136张（含风箭、无百搭），可吃上家、碰、明暗杠、旋风杠(东西南北)、喜杠(中发白)。',
        '• 胡牌四门槛：①必须开门(吃/碰/明杠) ②三色全(万筒条都有，飘胡免) ③带幺九(1/9/字牌) ④有叉(刻/杠，中发白或旋风杠可免)。',
        '• 特色番型：夹胡/边张/单吊(×2)、飘胡(×4)、手把一(飘胡单吊×4)、自摸(×2)、旋风杠/喜杠/杠牌均可叠加！',
        '• 提示：对局顶部实时显示【开门 / 三色 / 幺九 / 有叉】达成状态，绿勾代表已满足。'
      ],
      hasHonors: true,
      hasWild: false,
      hasBao: false,
      canChi: true,
      hasWindKong: true,
      needDingque: false,
      bloodBattle: false
    },
    liaoyang: {
      id: 'liaoyang',
      name: '辽阳麻将',
      tag: '混牌百搭 · 鸡牌加番 · 站着提 · 输三家',
      desc: '136张带混。翻牌下张为混、对应2张为鸡；胡牌三家均输分，点炮多1番且输家亮出副露带番叠加！',
      rulesDetail: [
        '• 混牌与鸡牌：翻牌下张为【混】(万能牌，不可打不可吃碰杠，误打不能胡，可顶幺九)。序数牌另两花色同点为【鸡】；风牌/箭牌按循环定混与鸡，每张鸡+1番。',
        '• 胡牌条件：点炮须开门，自摸可【站着提】(+1番)；正常须三色齐 + 带幺九(1/9/东南西北中发白/混均可顶幺九) + 有大叉(碰/刻/杠，东南西北中发白作掌可免叉)；七对、飘胡可缺门缺幺九！',
        '• 特色番型：素胡(无混+1)/自摸/庄家/站着提/闭门/杠上开花(×2)/海底捞/四归一/二八/鸡牌/三叉(+1)/四叉(+1)/飘胡(+1)/手把一/七对/大哥大。注：胡飘时三叉与四叉均单独计算；用混顶的二八或碰/叉不计番！',
        '• 输三家结算：无论自摸还是点炮，其余各家均需赔付；点炮者额外多1番，对手未开门(没吃碰明杠)也算闭门+1番，且各输家亮出的吃/碰/明杠若带番(亮鸡/亮二八/亮三叉/亮四叉/亮大哥大)均叠加到其输番中！胡后翻宝另计宝分。'
      ],
      hasHonors: true,
      hasWild: true,
      hasBao: false,
      hasPostWinBao: true,
      hasJiQiang: true,
      canChi: true,
      hasWindKong: false,
      needDingque: false,
      bloodBattle: false
    },
    jiajiawan: {
      id: 'jiajiawan',
      name: '贾家湾玩法',
      tag: '带混 · 可吃开门 · 清一色/三门全 · 输三家',
      desc: '136张带混(翻牌下张)。可吃可碰杠；须开门(七对除外)且清一色或三门全；胡牌三家都输，点炮多1番！',
      rulesDetail: [
        '• 混牌与动作：开局翻1张，下张为【混】百搭(如翻7万则8万为混)；可吃上家、碰、明暗杠与补杠。',
        '• 胡牌门槛：须开门(吃/碰/明杠均可开门，七对除外) + 只能【清一色(可含中发白东南西北)】或【万筒条三门都有】。',
        '• 翻番与结算：清一色翻番(×2)、全碰/碰碰胡翻番(×2)、自摸(+1番)、七对(+1番)、杠上开花(×2)；胡牌三家均输分，点炮者额外多1番！',
        '• 独立杠分：明杠/补杠1底分、暗杠2底分(多一倍)；起手凑齐【中发白】算明杠、【东西南北】算暗杠，亮出计分！'
      ],
      hasHonors: true,
      hasWild: true,
      hasBao: false,
      hasPostWinBao: false,
      hasJiQiang: false,
      canChi: true,
      hasWindKong: true,
      openingSpecialKongOnly: true,
      needDingque: false,
      bloodBattle: false
    },
    sichuan: {
      id: 'sichuan',
      name: '四川麻将',
      tag: '血战到底 · 必须定缺',
      desc: '仅万筒条(108张无字牌)，不可吃牌。开局定缺一门，打完缺门才能胡，余家血战到底！',
      rulesDetail: [
        '• 牌库与动作：仅万、筒、条三门（共108张，无风箭），不可吃牌，可碰、明暗杠。',
        '• 开局定缺：发牌后需选择一门花色作为“缺门”，手中有缺门牌时不能胡牌。',
        '• 血战到底：一家胡牌后牌局继续，直到3家胡牌或牌墙摸空！',
        '• 刮风下雨：杠牌立刻赢豆；支持平胡、对对胡、清一色、七对、龙七对、金钩钓！'
      ],
      hasHonors: false,
      hasWild: false,
      hasBao: false,
      canChi: false,
      hasWindKong: false,
      needDingque: true,
      bloodBattle: true
    }
  };

  function getTileName(id) {
    return TILES[id] ? TILES[id].label : '?';
  }

  function getSuit(id) {
    return TILES[id] ? TILES[id].suit : 'wan';
  }

  function isYaoJiu(id) {
    if (id >= 27 && id <= 33) return true; // 东南西北中发白
    const num = (id % 9) + 1;
    return num === 1 || num === 9;
  }

  function isDragon(id) {
    return id >= 31 && id <= 33; // 中发白
  }

  function isErBaTile(id) {
    return id >= 0 && id < 27 && (id % 9 === 1 || id % 9 === 7); // 2或8（万/筒/条）
  }

  function normalizeRulesetId(rulesetId) {
    if (rulesetId === 'xiyangtai') return 'jiajiawan';
    return RULESETS[rulesetId] ? rulesetId : 'shenyang';
  }

  /**
   * 辽阳麻将：根据翻牌计算「混牌」（下一张循环）
   * 万/筒/条：1->2..9->1；风：东->南->西->北->东；箭：中->发->白->中
   */
  function getNextTile(flipId) {
    if (flipId >= 0 && flipId < 27) {
      const suitBase = flipId - (flipId % 9);
      return suitBase + ((flipId % 9 + 1) % 9);
    }
    if (flipId >= 27 && flipId <= 30) {
      return 27 + ((flipId - 27 + 1) % 4);
    }
    if (flipId >= 31 && flipId <= 33) {
      return 31 + ((flipId - 31 + 1) % 3);
    }
    return 0;
  }

  /**
   * 辽阳麻将：根据翻牌计算「鸡牌」（无“枪”概念，全部统称为鸡）
   * - 序数牌(0..26)：另外两种花色同点数牌
   * - 风牌(27..30)：如揭东(27) → 南(28)为混，西(29)、北(30)为鸡
   * - 箭牌(31..33)：如揭中(31) → 发(32)为混，中(31)、白(33)为鸡
   */
  function getJiTiles(flipId) {
    if (flipId >= 0 && flipId < 27) {
      const numIdx = flipId % 9;
      const flipSuitIdx = Math.floor(flipId / 9); // 0=wan, 1=tong, 2=tiao
      const res = [];
      for (let s = 0; s < 3; s++) {
        if (s !== flipSuitIdx) res.push(s * 9 + numIdx);
      }
      return res;
    }
    if (flipId >= 27 && flipId <= 30) {
      const hun = getNextTile(flipId);
      return [27, 28, 29, 30].filter((id) => id !== flipId && id !== hun);
    }
    if (flipId >= 31 && flipId <= 33) {
      const hun = getNextTile(flipId);
      return [31, 32, 33].filter((id) => id !== hun);
    }
    return [];
  }
  const getJiQiangTiles = getJiTiles;

  function createDeck(rulesetId) {
    const cfg = RULESETS[normalizeRulesetId(rulesetId)] || RULESETS.shenyang;
    const maxId = cfg.hasHonors ? 34 : 27;
    const deck = [];
    for (let id = 0; id < maxId; id++) {
      for (let c = 0; c < 4; c++) deck.push(id);
    }
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
  }

  function sortHand(hand, wildId = -1, dingqueSuit = null) {
    return [...hand].sort((a, b) => {
      if (dingqueSuit) {
        const da = getSuit(a) === dingqueSuit ? 1 : 0;
        const db = getSuit(b) === dingqueSuit ? 1 : 0;
        if (da !== db) return da - db;
      }
      if (wildId >= 0) {
        if (a === wildId && b !== wildId) return -1;
        if (b === wildId && a !== wildId) return 1;
      }
      return a - b;
    });
  }

  // 获取所有副露展开后的全部牌
  function getMeldTiles(melds) {
    const arr = [];
    for (const m of melds || []) {
      if (m.tiles && m.tiles.length > 0) {
        arr.push(...m.tiles);
      } else if (m.tile !== undefined) {
        for (let k = 0; k < (m.count || 3); k++) arr.push(m.tile);
      }
    }
    return arr;
  }

  // 是否已开门（吃、碰、明杠；旋风杠/喜杠与暗杠不算开门）
  function hasOpenDoor(melds) {
    return (melds || []).some((m) => !m.concealed && m.type !== 'wind_kong' && m.type !== 'xi_kong');
  }

  // 是否含旋风杠或喜杠
  function hasSpecialKong(melds) {
    return (melds || []).some((m) => m.type === 'wind_kong' || m.type === 'xi_kong');
  }

  // 检查是否可吃（混牌不可参与吃牌）
  function getChiOptions(hand, tileId, wildId = -1) {
    if (tileId < 0 || tileId >= 27 || tileId === wildId) return [];
    const pos = tileId % 9;
    const suitBase = tileId - pos;
    const has = (id) => id !== wildId && hand.includes(id);
    const opts = [];
    if (pos >= 2 && has(suitBase + pos - 2) && has(suitBase + pos - 1)) {
      opts.push({
        use: [suitBase + pos - 2, suitBase + pos - 1],
        tiles: [suitBase + pos - 2, suitBase + pos - 1, tileId]
      });
    }
    if (pos >= 1 && pos <= 7 && has(suitBase + pos - 1) && has(suitBase + pos + 1)) {
      opts.push({
        use: [suitBase + pos - 1, suitBase + pos + 1],
        tiles: [suitBase + pos - 1, tileId, suitBase + pos + 1]
      });
    }
    if (pos <= 6 && has(suitBase + pos + 1) && has(suitBase + pos + 2)) {
      opts.push({
        use: [suitBase + pos + 1, suitBase + pos + 2],
        tiles: [tileId, suitBase + pos + 1, suitBase + pos + 2]
      });
    }
    return opts;
  }

  // 检查手中是否可亮出 旋风杠(东西南北) 或 喜杠(中发白)
  // 贾家湾玩法：仅起手或首轮抓牌(isOpeningTurn)可亮出；中发白算明杠(1底分)，东西南北算暗杠(2底分)
  function getSpecialKongOptions(hand, rulesetId, opts = {}) {
    const rid = normalizeRulesetId(rulesetId);
    const cfg = RULESETS[rid];
    if (!cfg || !cfg.hasWindKong) return [];
    if (cfg.openingSpecialKongOnly && !opts.isOpeningTurn) return [];
    const list = [];
    const wildId = opts.wildId !== undefined ? opts.wildId : -1;
    const hasTile = (id) => id !== wildId && hand.includes(id);

    if ([27, 28, 29, 30].every(hasTile)) {
      list.push({
        type: 'wind_kong',
        label: rid === 'jiajiawan' ? '🌪️ 东西南北(暗杠)' : '🌪️ 旋风杠',
        tiles: [27, 28, 29, 30],
        concealed: rid === 'jiajiawan'
      });
    }
    if ([31, 32, 33].every(hasTile)) {
      list.push({
        type: 'xi_kong',
        label: rid === 'jiajiawan' ? '🧧 中发白(明杠)' : '🧧 喜杠',
        tiles: [31, 32, 33],
        concealed: false
      });
    }
    return list;
  }

  // 递归收集所有合法面子拆解（区分纯自然刻子与用混顶替的刻子，用于精确判定辽阳三叉/四叉与二八）
  function collectMeldDecompositions(counts, wilds, tripletTiles = [], naturalTripletTiles = [], out = []) {
    let idx = -1;
    for (let i = 0; i < 34; i++) {
      if (counts[i] > 0) {
        idx = i;
        break;
      }
    }
    if (idx === -1) {
      if (wilds % 3 !== 0) return out;
      const extraWildTriplets = Math.floor(wilds / 3);
      const totalTriplets = tripletTiles.length + extraWildTriplets;
      out.push({
        ok: true,
        hasTriplet: totalTriplets > 0,
        tripletCount: totalTriplets,
        tripletTiles: [...tripletTiles],
        naturalTripletCount: naturalTripletTiles.length,
        naturalTripletTiles: [...naturalTripletTiles]
      });
      return out;
    }

    // 1. 刻子（纯自然3张刻子才计入 naturalTripletTiles；用混顶替的刻子不计入自然刻子）
    if (counts[idx] >= 3) {
      counts[idx] -= 3;
      tripletTiles.push(idx);
      naturalTripletTiles.push(idx);
      collectMeldDecompositions(counts, wilds, tripletTiles, naturalTripletTiles, out);
      naturalTripletTiles.pop();
      tripletTiles.pop();
      counts[idx] += 3;
    } else if (counts[idx] + wilds >= 3) {
      const needWild = 3 - counts[idx];
      const orig = counts[idx];
      counts[idx] = 0;
      tripletTiles.push(idx);
      collectMeldDecompositions(counts, wilds - needWild, tripletTiles, naturalTripletTiles, out);
      tripletTiles.pop();
      counts[idx] = orig;
    }

    // 2. 顺子
    if (idx < 27 && idx % 9 <= 6) {
      const take1 = counts[idx + 1] > 0 ? 1 : 0;
      const take2 = counts[idx + 2] > 0 ? 1 : 0;
      const needWild = (1 - take1) + (1 - take2);
      if (wilds >= needWild) {
        counts[idx] -= 1;
        counts[idx + 1] -= take1;
        counts[idx + 2] -= take2;
        collectMeldDecompositions(counts, wilds - needWild, tripletTiles, naturalTripletTiles, out);
        counts[idx] += 1;
        counts[idx + 1] += take1;
        counts[idx + 2] += take2;
      }
    } else if (idx < 27 && idx % 9 === 7 && counts[idx + 1] > 0 && wilds >= 1) {
      // [混(7), 8, 9] 顺子
      counts[idx] -= 1;
      counts[idx + 1] -= 1;
      collectMeldDecompositions(counts, wilds - 1, tripletTiles, naturalTripletTiles, out);
      counts[idx] += 1;
      counts[idx + 1] += 1;
    }

    return out;
  }

  /**
   * 计算辽阳麻将【二八】数量：
   * - 只有纯正（不用混顶替）的碰牌/杠牌/手牌自然刻子、自然作掌（将牌）或七对中的纯正 2/8 对子才算二八
   * - 用混顶的 2/8（如七对中 1张二万+1张混、或手牌中 2张二万+1张混作刻/1张二万+1张混作掌）均不算二八！
   * - 七对中每对纯正 2/8 算 1 个二八（4张相同的 2/8 在七对中算 2 个二八；3张+1混仅算 1 个二八）
   * - 正常 3n+2 胡牌中，同一种 2/8 即使有 4 张也最多只能算 1 个二八
   */
  function calcLiaoyangErBa(shape, counts, melds, wildId) {
    if (!shape) return 0;
    const isSevenPairs = shape.type === '七小对' || shape.type === '龙七对';
    if (isSevenPairs) {
      let erBaPairs = 0;
      for (let s = 0; s < 3; s++) {
        const id2 = s * 9 + 1;
        const id8 = s * 9 + 7;
        // 严格向下取整：1张2万+1张混不能算二八，必须2张真牌成对才算！
        if (id2 !== wildId && counts[id2] >= 2) erBaPairs += Math.floor(counts[id2] / 2);
        if (id8 !== wildId && counts[id8] >= 2) erBaPairs += Math.floor(counts[id8] / 2);
      }
      return erBaPairs;
    }

    // 正常胡牌/飘胡：仅统计不含混的碰/杠副露、纯自然手牌刻子与纯自然将牌中的 2/8（去重保证 4 个一样的最多算 1 个二八）
    const erBaSet = new Set();
    for (const m of melds || []) {
      if (m.type === 'pong' || m.type === 'kong' || (!m.type && (m.count || 3) >= 3)) {
        const tid = m.tile !== undefined ? m.tile : (m.tiles && m.tiles[0]);
        if (isErBaTile(tid)) erBaSet.add(tid);
      }
    }
    const natTriplets = shape.naturalTripletTiles || [];
    for (const tid of natTriplets) {
      if (isErBaTile(tid)) erBaSet.add(tid);
    }
    if (shape.pairIsNatural && isErBaTile(shape.pairTile)) {
      erBaSet.add(shape.pairTile);
    }
    return erBaSet.size;
  }

  function checkAllTriplets(counts, wilds) {
    let need = 0;
    for (let i = 0; i < 34; i++) {
      if (counts[i] > 0) {
        const rem = counts[i] % 3;
        if (rem !== 0) need += 3 - rem;
      }
    }
    return need <= wilds && (wilds - need) % 3 === 0;
  }

  /**
   * 检查标准牌型结构（不校验地方门槛），优先选择高番拆法（兼顾飘胡、纯自然三叉/四叉与辽阳二八）
   */
  function checkBasicHuShape(hand, melds = [], wildId = -1, allowSevenPairs = true) {
    if (hand.length % 3 !== 2) return null;

    const counts = new Array(34).fill(0);
    let wilds = 0;
    for (const id of hand) {
      if (wildId >= 0 && id === wildId) wilds += 1;
      else if (id >= 0 && id < 34) counts[id] += 1;
    }

    // 七对 / 龙七对
    if (allowSevenPairs && hand.length === 14 && (melds || []).length === 0) {
      let odd = 0;
      let hasFour = false;
      for (let i = 0; i < 34; i++) {
        if (counts[i] % 2 === 1) odd += 1;
        if (counts[i] === 4) hasFour = true;
      }
      if (odd <= wilds && (wilds - odd) % 2 === 0) {
        const res = {
          hu: true,
          type: hasFour ? '龙七对' : '七小对',
          isPiao: false,
          hasTripletInHand: false,
          tripletCount: 0,
          tripletTiles: [],
          naturalTripletCount: 0,
          naturalTripletTiles: [],
          pairTile: -1,
          pairIsNatural: false
        };
        res.erBaCount = calcLiaoyangErBa(res, counts, melds, wildId);
        return res;
      }
    }

    const meldsHasChi = (melds || []).some((m) => m.type === 'chi');
    const meldTriplets = (melds || []).filter((m) => m.type === 'pong' || m.type === 'kong' || (!m.type && (m.count || 3) >= 3)).length;

    function scoreCandidate(cand) {
      const natTotalTriplets = (cand.naturalTripletCount || 0) + meldTriplets;
      const chaFan = (natTotalTriplets >= 3 ? 1 : 0) + (natTotalTriplets >= 4 ? 1 : 0);
      // 优先选择满足「有大叉（碰/杠/刻）或东南西北中发白/双混作掌」的合法拆法，避免高番拆解误漏合法胡牌
      const candHasChaOrHonorPair = meldTriplets > 0
        || cand.hasTripletInHand
        || cand.isPiao
        || (cand.pairTile >= 27 && cand.pairTile <= 33)
        || cand.pairTile === -1;
      return (cand.isPiao ? 1000 : 0)
        + (candHasChaOrHonorPair ? 200 : 0)
        + (chaFan + cand.erBaCount) * 20
        + (cand.naturalTripletCount || 0) * 4
        + cand.tripletCount * 2
        + (cand.hasTripletInHand ? 1 : 0);
    }

    let bestRes = null;
    let bestScore = -1;

    function evaluateDecomps(decomps, pairTile, pairIsNatural, remWilds) {
      const isPiaoAll = !meldsHasChi && checkAllTriplets(counts, remWilds);
      for (const r of decomps) {
        const isPiao = isPiaoAll && r.tripletCount * 3 === hand.length - 2;
        const cand = {
          hu: true,
          type: isPiao ? '飘胡' : '标准胡',
          isPiao,
          hasTripletInHand: r.hasTriplet,
          tripletCount: r.tripletCount,
          tripletTiles: r.tripletTiles,
          naturalTripletCount: r.naturalTripletCount || 0,
          naturalTripletTiles: r.naturalTripletTiles || [],
          pairTile,
          pairIsNatural: Boolean(pairIsNatural)
        };
        cand.erBaCount = calcLiaoyangErBa(cand, counts, melds, wildId);
        const sc = scoreCandidate(cand);
        if (!bestRes || sc > bestScore) {
          bestRes = cand;
          bestScore = sc;
        }
      }
    }

    for (let i = 0; i < 34; i++) {
      if (counts[i] >= 2) {
        counts[i] -= 2;
        const decomps = collectMeldDecompositions(counts, wilds, [], [], []);
        if (decomps.length > 0) evaluateDecomps(decomps, i, true, wilds);
        counts[i] += 2;
      } else if (counts[i] === 1 && wilds >= 1) {
        counts[i] -= 1;
        const decomps = collectMeldDecompositions(counts, wilds - 1, [], [], []);
        if (decomps.length > 0) evaluateDecomps(decomps, i, false, wilds - 1);
        counts[i] += 1;
      }
    }

    if (wilds >= 2) {
      const decomps = collectMeldDecompositions(counts, wilds - 2, [], [], []);
      if (decomps.length > 0) evaluateDecomps(decomps, -1, false, wilds - 2);
    }

    return bestRes;
  }

  /**
   * 实时评估当前手牌在沈阳/辽阳规则下的胡牌门槛达成情况（用于 HUD 展示与校验）
   */
  function getRuleStatus(hand, melds = [], rulesetId = 'shenyang', extra = {}) {
    const rid = normalizeRulesetId(rulesetId);
    const allTiles = [...hand, ...getMeldTiles(melds)];
    const suits = new Set(allTiles.map((id) => getSuit(id)));
    const hasThreeSuits = suits.has('wan') && suits.has('tong') && suits.has('tiao');
    const hasYJ = allTiles.some((id) => isYaoJiu(id));
    const opened = hasOpenDoor(melds);
    const specialKong = hasSpecialKong(melds);

    // 叉：有碰/明暗杠，或手中有刻子，或有中发白对子/刻子，或有旋风杠/喜杠
    const meldTriplet = (melds || []).some((m) => m.type === 'pong' || m.type === 'kong' || (!m.type && m.count >= 3));
    const counts = new Array(34).fill(0);
    for (const id of hand) if (id >= 0 && id < 34) counts[id] += 1;
    const handTriplet = counts.some((c) => c >= 3);
    const hasDragonPairOrMore = [31, 32, 33].some((d) => counts[d] >= 2) || (melds || []).some((m) => m.tile >= 31 && m.tile <= 33);
    const hasCha = meldTriplet || handTriplet || hasDragonPairOrMore || specialKong;

    if (rid === 'shenyang') {
      return [
        { key: 'open', label: '开门', ok: opened },
        { key: 'three', label: '三色全', ok: hasThreeSuits },
        { key: 'yj', label: '带幺九', ok: hasYJ },
        { key: 'cha', label: '有叉', ok: hasCha }
      ];
    }
    if (rid === 'liaoyang') {
      const wId = extra.wildId !== undefined ? extra.wildId : -1;
      const lySuits = new Set(allTiles.filter((id) => id !== wId).map((id) => getSuit(id)));
      const lyThreeSuits = lySuits.has('wan') && lySuits.has('tong') && lySuits.has('tiao');
      // 辽阳：1/9、东南西北中发白、以及混牌均可顶幺九
      const lyHasYJ = allTiles.some((id) => isYaoJiu(id) || (wId >= 0 && id === wId));
      // 辽阳：有大叉（碰/杠/刻子）或东南西北中发白作掌（含字牌+混或双混）即可免叉
      const wildCnt = wId >= 0 ? hand.filter((id) => id === wId).length : 0;
      const hasHonorPairPossible = [27, 28, 29, 30, 31, 32, 33].some((h) => {
        if (h === wId) return false;
        return counts[h] >= 2 || (counts[h] === 1 && wildCnt >= 1);
      }) || wildCnt >= 2;
      const lyHasCha = meldTriplet || handTriplet || hasHonorPairPossible;
      const list = [
        { key: 'open', label: opened ? '已开门' : '站着提(自摸)', ok: opened },
        { key: 'three', label: '三色齐', ok: lyThreeSuits },
        { key: 'yj', label: '带幺九', ok: lyHasYJ },
        { key: 'cha', label: '有叉/字掌', ok: lyHasCha }
      ];
      if (extra.discardedHun) {
        list.push({ key: 'ban', label: '误打混禁胡', ok: false });
      }
      return list;
    }
    if (rid === 'jiajiawan') {
      const nonWild = extra.wildId >= 0 ? allTiles.filter((id) => id !== extra.wildId) : allTiles;
      const nwSuits = new Set(nonWild.map((id) => getSuit(id)));
      const numSuits = ['wan', 'tong', 'tiao'].filter((s) => nwSuits.has(s)).length;
      // 贾家湾玩法：清一色允许包含中发白、东南西北（仅要求万/筒/条序数花色不超过1门）
      const isQingYiSe = numSuits <= 1;
      const isThreeAll = numSuits === 3;
      return [
        { key: 'open', label: '开门(七对免)', ok: opened },
        { key: 'suit', label: isQingYiSe ? '清一色' : '清一色/三门全', ok: isQingYiSe || isThreeAll }
      ];
    }
    return [];
  }

  /**
   * 完整胡牌判定（严格校验 沈阳 / 辽阳 / 四川 各自的地方门槛）
   */
  function canHu(hand, wildId = -1, dingqueSuit = null, opts = {}) {
    const rulesetId = normalizeRulesetId(opts.rulesetId || 'shenyang');
    const melds = opts.melds || [];
    const allowSevenPairs = rulesetId !== 'shenyang';

    if (dingqueSuit && hand.some((id) => getSuit(id) === dingqueSuit)) return false;

    const shape = checkBasicHuShape(hand, melds, wildId, allowSevenPairs);
    if (!shape) return false;

    const allTiles = [...hand, ...getMeldTiles(melds)];

    if (rulesetId === 'shenyang') {
      // 1. 必须开门（吃/碰/明杠）
      if (!hasOpenDoor(melds)) return false;

      // 2. 必须三色全（飘胡可豁免三色全）
      const suits = new Set(allTiles.map((id) => getSuit(id)));
      const hasThreeSuits = suits.has('wan') && suits.has('tong') && suits.has('tiao');
      if (!hasThreeSuits && !shape.isPiao) return false;

      // 3. 必须带幺九（1/9或字牌）
      const hasYJ = allTiles.some((id) => isYaoJiu(id));
      if (!hasYJ) return false;

      // 4. 必须有叉（刻子/杠；中发白将/刻或旋风杠/喜杠可免叉）
      const meldTriplet = melds.some((m) => m.type === 'pong' || m.type === 'kong' || (!m.type && m.count >= 3));
      const hasDragon = [31, 32, 33].some((d) => allTiles.filter((t) => t === d).length >= 2);
      const hasCha = meldTriplet || shape.hasTripletInHand || shape.isPiao || hasDragon || hasSpecialKong(melds);
      if (!hasCha) return false;
    } else if (rulesetId === 'liaoyang') {
      // 0. 误打混牌本局禁止胡牌
      if (opts.discardedHun) return false;

      const isSevenPairs = shape.type === '七小对' || shape.type === '龙七对';
      const isHandOne = hand.length === 2;

      // 1. 必须开门（吃/碰/明杠）；仅七对或自摸(站着提)可不开门
      if (!hasOpenDoor(melds) && !isSevenPairs && !opts.isSelfDraw) return false;

      // 2. 正常情况下不能缺门（万筒条三色齐）；七对、碰碰胡（飘胡）、手把一可缺门
      const suits = new Set(allTiles.filter((id) => id !== wildId).map((id) => getSuit(id)));
      const hasThreeSuits = suits.has('wan') && suits.has('tong') && suits.has('tiao');
      if (!hasThreeSuits && !shape.isPiao && !isHandOne && !isSevenPairs) return false;

      // 3. 正常情况下不能缺幺九（1/9、东南西北中发白、混牌均可顶幺九）；七对、飘胡可缺幺九
      const hasYJ = allTiles.some((id) => isYaoJiu(id) || (wildId >= 0 && id === wildId));
      if (!hasYJ && !isSevenPairs && !shape.isPiao) return false;

      // 4. 正常情况下须有大叉（碰牌/杠牌/手牌刻子）；若东南西北中发白作掌（或双混作掌）、七对、飘胡则可不用大叉
      const meldTriplet = melds.some((m) => m.type === 'pong' || m.type === 'kong' || (!m.type && (m.count || 3) >= 3));
      const isHonorPair = (shape.pairTile >= 27 && shape.pairTile <= 33) || shape.pairTile === -1;
      const hasChaOrHonorPair = meldTriplet || shape.hasTripletInHand || shape.isPiao || isSevenPairs || isHonorPair;
      if (!hasChaOrHonorPair) return false;
    } else if (rulesetId === 'jiajiawan') {
      const isSevenPairs = shape.type === '七小对' || shape.type === '龙七对';
      // 1. 不开门不能胡（吃、碰、明杠均可开门，七对除外）
      if (!hasOpenDoor(melds) && !isSevenPairs) return false;

      // 2. 只能清一色（允许包含中发白、东南西北，即序数花色<=1门）或者三门都有（万筒条全齐）
      const nonWild = wildId >= 0 ? allTiles.filter((id) => id !== wildId) : allTiles;
      const suits = new Set(nonWild.map((id) => getSuit(id)));
      const numSuits = ['wan', 'tong', 'tiao'].filter((s) => suits.has(s)).length;
      const isQingYiSe = numSuits <= 1;
      const isThreeAll = numSuits === 3;
      if (!isQingYiSe && !isThreeAll) return false;
    }

    return shape;
  }

  /**
   * 辽阳麻将：计算单个输家「亮出来的吃/碰/明杠」所带的番数
   * 暗杠不亮牌不计入；亮出部分可触发：鸡牌(+1/张)、二八碰/杠(+1/个)、三岔(+1)/四岔(+2)、大哥大(中发白≥3张 +1)
   */
  function calcLiaoyangExposedMeldFan(melds, jiTiles = []) {
    const exposed = (melds || []).filter((m) => !m.concealed);
    if (exposed.length === 0) return { fan: 0, tags: [] };

    let fan = 0;
    const tags = [];
    const exposedTiles = getMeldTiles(exposed);

    // 1. 亮出鸡牌（吃/碰/明杠中包含的每张鸡牌均 +1番）
    if (Array.isArray(jiTiles) && jiTiles.length > 0) {
      const jiCnt = exposedTiles.filter((id) => jiTiles.includes(id)).length;
      if (jiCnt > 0) {
        fan += jiCnt;
        tags.push(`亮鸡×${jiCnt}+${jiCnt}番`);
      }
    }

    // 2. 亮出二八（仅碰牌/明杠的 2 或 8 算二八，吃牌顺子里的 2/8 不算）
    let erBaCnt = 0;
    let tripletCnt = 0;
    exposed.forEach((m) => {
      const isTriplet = m.type === 'pong' || m.type === 'kong' || (!m.type && (m.count || 3) >= 3);
      if (isTriplet) {
        tripletCnt += 1;
        const tid = m.tile !== undefined ? m.tile : (m.tiles && m.tiles[0]);
        if (tid !== undefined && isErBaTile(tid)) erBaCnt += 1;
      }
    });
    if (erBaCnt > 0) {
      fan += erBaCnt;
      tags.push(`亮二八×${erBaCnt}+${erBaCnt}番`);
    }

    // 3. 亮出三叉 / 四叉（三叉与四叉单独计算，均计入）
    if (tripletCnt >= 3) {
      fan += 1;
      tags.push('亮三叉+1番');
    }
    if (tripletCnt >= 4) {
      fan += 1;
      tags.push('亮四叉+1番');
    }

    // 4. 亮出大哥大（亮出中发白 ≥ 3张）
    const dragonCnt = exposedTiles.filter((id) => isDragon(id)).length;
    if (dragonCnt >= 3) {
      fan += 1;
      tags.push('亮大哥大+1番');
    }

    return { fan, tags };
  }

  /**
   * 辽阳麻将按番数换算倍数与底分（支持每家输家独立结算）
   */
  function calcLiaoyangFanCoins(fan, isKongWin = false, baoCoins = 0) {
    const safeFan = Math.max(1, fan);
    const baseMult = Math.pow(2, Math.min(5, Math.max(0, safeFan - 1 - (isKongWin ? 1 : 0))));
    const mult = isKongWin ? baseMult * 2 : baseMult;
    const baseCoins = 5 * mult;
    return { fan: safeFan, mult, baseCoins, coins: baseCoins + baoCoins };
  }

  /**
   * 贾家湾玩法按番数换算倍数与胡牌底分（点炮者比其余两家多1番）
   */
  function calcJiajiawanFanCoins(fan, isKongWin = false) {
    const safeFan = Math.max(1, fan);
    const baseMult = Math.pow(2, Math.min(5, Math.max(0, safeFan - 1 - (isKongWin ? 1 : 0))));
    const mult = isKongWin ? baseMult * 2 : baseMult;
    const baseCoins = 8 * mult;
    return { fan: safeFan, mult, baseCoins };
  }

  /**
   * 完整番数与倍数分析（正宗 沈阳 / 辽阳 / 贾家湾 / 四川）
   */
  function analyzeWin(hand, melds, wildId, isSelfDraw, rulesetId = 'shenyang', tingCount = 2, dingqueSuit = null, extra = {}) {
    const rid = normalizeRulesetId(rulesetId);
    const res = canHu(hand, wildId, dingqueSuit, { rulesetId: rid, melds, discardedHun: extra.discardedHun, isSelfDraw });
    if (!res) return null;

    // ==================== 贾家湾玩法专属番型 + 独立杠分 ====================
    if (rid === 'jiajiawan') {
      const tags = [];
      let fan = 1; // 底番 1 番
      const allTiles = [...hand, ...getMeldTiles(melds)];
      const nonWild = wildId >= 0 ? allTiles.filter((id) => id !== wildId) : allTiles;
      const suits = new Set(nonWild.map((id) => getSuit(id)));
      const numSuits = ['wan', 'tong', 'tiao'].filter((s) => suits.has(s)).length;
      // 贾家湾玩法：清一色可包含中发白、东南西北
      const isQingYiSe = numSuits <= 1;
      const isSevenPairs = res.type === '七小对' || res.type === '龙七对';

      if (isSelfDraw) {
        tags.push('自摸 +1番');
        fan += 1;
      }
      if (isQingYiSe) {
        tags.push('清一色 翻番(×2)');
        fan += 1;
      }
      if (res.isPiao) {
        tags.push('全碰牌/碰碰胡 翻番(×2)');
        fan += 1;
      }
      if (isSevenPairs) {
        tags.push('七对 +1番');
        fan += 1;
      }
      if (extra.isKongWin) {
        tags.push('杠上开花 翻倍(×2)');
        fan += 1;
      }

      // 杠牌独立计算（不混入番数）：明杠(含中发白) 1底分(8分)，暗杠(含东西南北) 2底分(16分，多一倍)
      let mingKongCnt = 0;
      let anKongCnt = 0;
      (melds || []).forEach((m) => {
        if (m.type === 'xi_kong' || (m.type === 'kong' && !m.concealed)) mingKongCnt += 1;
        else if (m.type === 'wind_kong' || (m.type === 'kong' && m.concealed)) anKongCnt += 1;
      });
      const kongCoins = mingKongCnt * 8 + anKongCnt * 16;
      if (mingKongCnt > 0) tags.push(`明杠×${mingKongCnt} (+${mingKongCnt * 8}杠分)`);
      if (anKongCnt > 0) tags.push(`暗杠×${anKongCnt} (+${anKongCnt * 16}杠分)`);
      if (tags.length === 0) tags.push('平胡 1番');

      const { mult, baseCoins } = calcJiajiawanFanCoins(fan, Boolean(extra.isKongWin));
      return {
        fan,
        mult,
        tags,
        baseCoins,
        kongCoins,
        coins: baseCoins + kongCoins,
        isKongWin: Boolean(extra.isKongWin)
      };
    }

    // ==================== 辽阳麻将专属番型叠加 + 宝分（赢家基础番；点炮+1与输家亮牌番按输家逐家结算） ====================
    if (rid === 'liaoyang') {
      const tags = [];
      let fan = 1; // 底番 1 番
      const allTiles = [...hand, ...getMeldTiles(melds)];
      const isSevenPairs = res.type === '七小对' || res.type === '龙七对';
      const hasWildTile = wildId >= 0 && allTiles.includes(wildId);

      // 素胡：全手没有使用混牌胡牌 +1番
      if (!hasWildTile) {
        tags.push('素胡 +1番');
        fan += 1;
      }

      if (isSelfDraw) {
        tags.push('自摸 +1番');
        fan += 1;
      }

      // 若赢家是庄家，对所有输家均生效；闲家赢时仅庄家输家单独加庄家番
      if (extra.isWinnerDealer !== undefined ? extra.isWinnerDealer : extra.isDealerInvolved) {
        tags.push('庄家 +1番');
        fan += 1;
      }

      if (!hasOpenDoor(melds)) {
        if (isSelfDraw) {
          tags.push('站着提 +1番');
          fan += 1;
        } else {
          tags.push('闭门 +1番');
          fan += 1;
        }
      }

      if (extra.isKongWin) {
        tags.push('杠上开花 翻倍(×2)');
        fan += 1;
      }

      if (extra.isHaidi) {
        tags.push('海底捞 +1番');
        fan += 1;
      }

      // 四归一：手牌中四张相同未杠（不含混）
      const handCounts = new Array(34).fill(0);
      for (const id of hand) {
        if (id >= 0 && id < 34 && id !== wildId) handCounts[id] += 1;
      }
      let siGuiYi = 0;
      for (let i = 0; i < 34; i++) {
        if (handCounts[i] === 4) siGuiYi += 1;
      }
      if (siGuiYi > 0) {
        tags.push(`四归一${siGuiYi > 1 ? '×' + siGuiYi : ''} +${siGuiYi}番`);
        fan += siGuiYi;
      }

      // 二八：只有被当作碰牌（副露碰/杠、手牌刻子）、作掌（将牌）或七对中对应的 2/8 才算二八；4张相同正常胡牌只算1个二八
      const erBaCount = res.erBaCount !== undefined
        ? res.erBaCount
        : calcLiaoyangErBa(res, handCounts, melds, wildId);
      if (erBaCount > 0) {
        tags.push(`二八×${erBaCount} +${erBaCount}番`);
        fan += erBaCount;
      }

      // 鸡牌：手中或亮出的鸡牌（1番/个，无“枪”概念）
      const jiTiles = extra.jiTiles || extra.jiQiangTiles || [];
      if (jiTiles.length > 0) {
        const jiCount = allTiles.filter((id) => jiTiles.includes(id)).length;
        if (jiCount > 0) {
          tags.push(`鸡牌×${jiCount} +${jiCount}番`);
          fan += jiCount;
        }
      }

      // 三叉 (+1番) / 四叉 (+1番)：严格只计纯自然碰/杠/手牌暗刻（用混顶替的叉不计入，飘胡时三叉与四叉均单独计算在内！）
      const meldTriplets = (melds || []).filter((m) => m.type === 'pong' || m.type === 'kong' || (!m.type && (m.count || 3) >= 3)).length;
      const naturalTotalTriplets = (res.naturalTripletCount || 0) + meldTriplets;
      if (naturalTotalTriplets >= 3) {
        tags.push('三叉 +1番');
        fan += 1;
      }
      if (naturalTotalTriplets >= 4) {
        tags.push('四叉 +1番');
        fan += 1;
      }

      if (res.isPiao) {
        tags.push('飘胡 +1番');
        fan += 1;
      }

      if (hand.length === 2) {
        tags.push('手把一 +1番');
        fan += 1;
      }

      if (isSevenPairs) {
        tags.push('七对 +1番');
        fan += 1;
      }

      // 大哥大：纯正中发白有任意三张以上（混牌不计入）
      const dragonTotal = allTiles.filter((id) => id !== wildId && isDragon(id)).length;
      if (dragonTotal >= 3) {
        tags.push('大哥大 +1番');
        fan += 1;
      }

      if (tags.length === 0) tags.push('平胡 1番');

      // 宝牌单独结算（不计入番数封顶；中3张算满宝额外加宝分，平和数值不暴涨）
      let baoHits = 0;
      let baoCoins = 0;
      let isManBao = false;
      if (extra.postWinBaoTile !== undefined && extra.postWinBaoTile >= 0) {
        baoHits = allTiles.filter((id) => id === extra.postWinBaoTile).length;
        if (baoHits >= 3) {
          isManBao = true;
          baoCoins = baoHits * 10 + 20; // 满宝额外奖励
        } else if (baoHits > 0) {
          baoCoins = baoHits * 10;
        }
      }

      const { mult, baseCoins, coins } = calcLiaoyangFanCoins(fan, Boolean(extra.isKongWin), baoCoins);
      return {
        fan,
        mult,
        tags,
        baseCoins,
        baoTile: extra.postWinBaoTile !== undefined ? extra.postWinBaoTile : -1,
        baoHits,
        isManBao,
        baoCoins,
        coins,
        isKongWin: Boolean(extra.isKongWin)
      };
    }

    // ==================== 沈阳麻将 / 四川麻将 ====================
    const tags = [];
    let fan = 1;

    if (isSelfDraw) {
      tags.push('自摸 +1番');
      fan += 1;
    }

    if (extra.isKongWin) {
      tags.push('杠上开花 翻倍(×2)');
      fan += 1;
    }

    if (res.type === '龙七对') {
      tags.push('龙七对 +3番');
      fan += 3;
    } else if (res.type === '七小对') {
      tags.push('七小对 +2番');
      fan += 2;
    } else if (res.isPiao) {
      if (rid === 'sichuan') {
        tags.push('对对胡 +1番');
        fan += 1;
      } else {
        tags.push('飘胡 +2番');
        fan += 2;
        if (hand.length === 2) {
          tags.push('手把一 +2番');
          fan += 2;
        }
      }
    }

    // 夹胡 / 边张 / 单吊（沈阳仅听 1 张时加番）
    if (tingCount === 1 && rid === 'shenyang' && !(res.isPiao && hand.length === 2)) {
      tags.push('夹胡/单吊 +1番');
      fan += 1;
    }

    // 四川金钩钓
    if (hand.length === 2 && rid === 'sichuan') {
      tags.push('金钩钓 +2番');
      fan += 2;
    }

    // 清一色（四川支持；沈阳要求三色全，不计清一色）
    if (rid === 'sichuan') {
      const allTiles = [...hand, ...getMeldTiles(melds)];
      const suits = new Set(allTiles.map((id) => getSuit(id)));
      const numSuits = ['wan', 'tong', 'tiao'].filter((s) => suits.has(s)).length;
      if (numSuits === 1) {
        tags.push('清一色 +2番');
        fan += 2;
      }
    }

    // 旋风杠 / 喜杠 / 普通杠加番
    const windKongs = (melds || []).filter((m) => m.type === 'wind_kong').length;
    const xiKongs = (melds || []).filter((m) => m.type === 'xi_kong').length;
    const normalKongs = (melds || []).filter((m) => m.type === 'kong' || (!m.type && m.count === 4)).length;
    if (windKongs > 0) {
      tags.push(`旋风杠×${windKongs} +${windKongs}番`);
      fan += windKongs;
    }
    if (xiKongs > 0) {
      tags.push(`喜杠×${xiKongs} +${xiKongs}番`);
      fan += xiKongs;
    }
    if (normalKongs > 0) {
      tags.push(`杠牌×${normalKongs} +${normalKongs}番`);
      fan += normalKongs;
    }

    // 沈阳：手牌或副露含中发白刻子额外+1番
    if (rid === 'shenyang') {
      const dragonTriplet = [31, 32, 33].some((d) => {
        const inHand = hand.filter((id) => id === d).length >= 3;
        const inMeld = (melds || []).some((m) => m.tile === d && (m.count || 3) >= 3);
        return inHand || inMeld;
      });
      if (dragonTriplet) {
        tags.push('箭牌刻 +1番');
        fan += 1;
      }
    }

    if (tags.length === 0) tags.push('平胡 1番');
    const baseMult = Math.pow(2, Math.min(4, Math.max(0, fan - 1 - (extra.isKongWin ? 1 : 0))));
    const mult = extra.isKongWin ? baseMult * 2 : baseMult;
    return {
      fan,
      mult,
      tags,
      coins: 8 * mult
    };
  }

  /**
   * 听牌与每张听牌对应番数计算
   */
  function getTingDetails(hand13, melds, wildId, rulesetId, dingqueSuit = null, extra = {}) {
    const rid = normalizeRulesetId(rulesetId);
    if (hand13.length % 3 !== 1) return [];
    if (dingqueSuit && hand13.some((id) => getSuit(id) === dingqueSuit)) return [];
    if (extra.discardedHun) return [];

    const cfg = RULESETS[rid] || RULESETS.shenyang;
    const maxId = cfg.hasHonors ? 34 : 27;
    const lyStandingSelfDraw = rid === 'liaoyang' && !hasOpenDoor(melds);
    const rawWins = [];
    for (let t = 0; t < maxId; t++) {
      if (dingqueSuit && getSuit(t) === dingqueSuit) continue;
      if (canHu([...hand13, t], wildId, dingqueSuit, { rulesetId: rid, melds, discardedHun: extra.discardedHun, isSelfDraw: lyStandingSelfDraw })) {
        rawWins.push(t);
      }
    }

    return rawWins.map((t) => {
      const info = analyzeWin([...hand13, t], melds, wildId, lyStandingSelfDraw, rid, rawWins.length, dingqueSuit, extra);
      return {
        tileId: t,
        fan: info ? info.fan : 1,
        mult: info ? info.mult : 1,
        mainTag: info && info.tags[0] ? info.tags[0].split(' ')[0] : '平胡'
      };
    });
  }

  function pickRecommendedDingque(hand) {
    const counts = { wan: 0, tong: 0, tiao: 0 };
    hand.forEach((id) => {
      const s = getSuit(id);
      if (counts[s] !== undefined) counts[s] += 1;
    });
    return Object.entries(counts).sort((a, b) => a[1] - b[1])[0][0];
  }

  function chooseAIDiscard(hand, melds, wildId, rulesetId, dingqueSuit = null) {
    const rid = normalizeRulesetId(rulesetId);
    if (dingqueSuit) {
      const dq = hand.find((id) => getSuit(id) === dingqueSuit);
      if (dq !== undefined) return dq;
    }

    // 尝试打听牌最多的一张
    let bestTile = -1;
    let bestScore = -1;
    const tried = new Set();
    for (let i = 0; i < hand.length; i++) {
      const t = hand[i];
      if (t === wildId || tried.has(t)) continue;
      tried.add(t);
      const rest = [...hand];
      rest.splice(i, 1);
      const tings = getTingDetails(rest, melds, wildId, rid, dingqueSuit);
      if (tings.length > bestScore) {
        bestScore = tings.length;
        bestTile = t;
      }
    }
    if (bestTile !== -1 && bestScore > 0) return bestTile;

    const counts = new Array(34).fill(0);
    for (const id of hand) {
      if (id >= 0 && id < 34) counts[id] += 1;
    }

    // 沈阳麻将 AI 尽量保留三色与幺九
    const allTiles = [...hand, ...getMeldTiles(melds)];
    const suitCounts = { wan: 0, tong: 0, tiao: 0 };
    allTiles.forEach((id) => {
      const s = getSuit(id);
      if (suitCounts[s] !== undefined) suitCounts[s] += 1;
    });
    const yjCount = allTiles.filter((id) => isYaoJiu(id)).length;

    let worst = hand.find((id) => id !== wildId);
    if (worst === undefined) return hand[0];
    let minVal = Infinity;

    for (const id of hand) {
      if (id === wildId) continue;
      let val = 0;
      if (counts[id] >= 2) val += counts[id] * 18;
      if (id < 27) {
        const pos = id % 9;
        if (pos > 0 && counts[id - 1] > 0) val += 10;
        if (pos < 8 && counts[id + 1] > 0) val += 10;
        if (pos > 1 && counts[id - 2] > 0) val += 4;
        if (pos < 7 && counts[id + 2] > 0) val += 4;
        if ((rid === 'shenyang' || rid === 'liaoyang') && suitCounts[getSuit(id)] <= 2) val += 16;
      } else {
        val -= isDragon(id) ? 0 : 4;
      }
      if ((rid === 'shenyang' || rid === 'liaoyang') && isYaoJiu(id) && yjCount <= 2) {
        val += 14;
      }
      if (val < minVal) {
        minVal = val;
        worst = id;
      }
    }
    return worst;
  }

  const exported = {
    TILES,
    RULESETS,
    getTileName,
    getSuit,
    isYaoJiu,
    isDragon,
    isErBaTile,
    normalizeRulesetId,
    getNextTile,
    getJiTiles,
    getJiQiangTiles,
    createDeck,
    sortHand,
    getMeldTiles,
    hasOpenDoor,
    getChiOptions,
    getSpecialKongOptions,
    getRuleStatus,
    canHu,
    calcLiaoyangExposedMeldFan,
    calcLiaoyangFanCoins,
    calcJiajiawanFanCoins,
    analyzeWin,
    getTingDetails,
    pickRecommendedDingque,
    chooseAIDiscard
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
  else root.MJEngine = exported;
})(typeof globalThis !== 'undefined' ? globalThis : this);
