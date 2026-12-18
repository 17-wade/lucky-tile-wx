/**
 * 扩展麻将引擎：支持 万(0-8) / 筒(9-17) / 条(18-26) / 字(27-33)
 * 内置 3 大玩法：沈阳麻将、辽阳麻将、四川麻将（血战定缺）
 * 提供精确听牌 + 实时番数计算、杠牌、夹胡/清一色/七对/龙七对/宝牌番型分析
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
      tag: '东北经典 · 夹胡飘胡',
      desc: '含万筒条+风箭(136张)。特色：夹胡翻倍、飘胡(对对胡)×4、清一色×8、门清×2！',
      rulesDetail: [
        '• 牌库：万、筒、条 + 东南西北中发白（136张），开局翻1张福牌可百搭。',
        '• 夹胡(×2)：听牌仅胡中间一张（如46万听5万）或单吊将牌时番数翻倍。',
        '• 飘胡/碰碰胡(×4)：全部由刻子(3张相同)与将牌组成。',
        '• 门清(×2)：未碰过牌直接胡牌；清一色(×8)：全副牌为同一花色。',
        '• 站立自摸(×2)与杠牌(×2)均可叠加计算！'
      ],
      hasHonors: true,
      hasWild: true,
      needDingque: false,
      bloodBattle: false
    },
    liaoyang: {
      id: 'liaoyang',
      name: '辽阳麻将',
      tag: '宝牌翻倍 · 喜杠加番',
      desc: '含万筒条+风箭(136张)。特色：翻宝牌百搭且每张宝牌额外+1番，中发白喜牌加番！',
      rulesDetail: [
        '• 牌库：万、筒、条 + 东南西北中发白（136张），翻出“宝牌”可当任意牌。',
        '• 宝牌加持：胡牌时手牌中每含1张宝牌额外×2倍，运气越好番数越高！',
        '• 喜牌/箭牌(×2)：手牌或碰牌中含有中/发/白刻子时额外翻倍。',
        '• 夹胡(×2)、七小对(×4)、飘胡(×4)、自摸(×2)均支持叠加。'
      ],
      hasHonors: true,
      hasWild: true,
      needDingque: false,
      bloodBattle: false
    },
    sichuan: {
      id: 'sichuan',
      name: '四川麻将',
      tag: '血战到底 · 必须定缺',
      desc: '仅万筒条(108张无字牌)。开局定缺一门，打完缺门才能胡，一家胡牌后余家血战到底！',
      rulesDetail: [
        '• 牌库：仅万、筒、条三门（共108张，无风牌与箭牌）。',
        '• 开局定缺：发牌后需选择一门花色作为“缺门”，手中有缺门牌时不能胡牌。',
        '• 血战到底：一家胡牌后牌局继续，直到3家胡牌或牌墙摸空！',
        '• 刮风下雨：杠牌立刻赢取欢乐豆；支持平胡(1番)、对对胡(2番)、清一色(4番)、七对(4番)、龙七对(8番)！'
      ],
      hasHonors: false,
      hasWild: false,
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

  function createDeck(rulesetId) {
    const cfg = RULESETS[rulesetId] || RULESETS.shenyang;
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

  function sortHand(hand, wildId, dingqueSuit = null) {
    return [...hand].sort((a, b) => {
      // 定缺牌放最右边方便优先打出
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

  // 递归判断是否能组成全顺子/刻子面子（支持34张牌）
  function canFormMelds(counts, wilds) {
    let idx = -1;
    for (let i = 0; i < 34; i++) {
      if (counts[i] > 0) {
        idx = i;
        break;
      }
    }
    if (idx === -1) return wilds % 3 === 0;

    // 1. 刻子
    if (counts[idx] >= 3) {
      counts[idx] -= 3;
      if (canFormMelds(counts, wilds)) {
        counts[idx] += 3;
        return true;
      }
      counts[idx] += 3;
    } else if (counts[idx] + wilds >= 3) {
      const needWild = 3 - counts[idx];
      const orig = counts[idx];
      counts[idx] = 0;
      if (canFormMelds(counts, wilds - needWild)) {
        counts[idx] = orig;
        return true;
      }
      counts[idx] = orig;
    }

    // 2. 顺子（同一花色内，且 posInSuit <= 6）
    if (idx < 27 && idx % 9 <= 6) {
      let needWild = 0;
      const take1 = counts[idx + 1] > 0 ? 1 : 0;
      const take2 = counts[idx + 2] > 0 ? 1 : 0;
      if (!take1) needWild += 1;
      if (!take2) needWild += 1;
      if (wilds >= needWild) {
        counts[idx] -= 1;
        counts[idx + 1] -= take1;
        counts[idx + 2] -= take2;
        if (canFormMelds(counts, wilds - needWild)) {
          counts[idx] += 1;
          counts[idx + 1] += take1;
          counts[idx + 2] += take2;
          return true;
        }
        counts[idx] += 1;
        counts[idx + 1] += take1;
        counts[idx + 2] += take2;
      }
    }

    return false;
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

  function canHu(hand, wildId = -1, dingqueSuit = null) {
    if (hand.length % 3 !== 2) return false;
    if (dingqueSuit && hand.some((id) => getSuit(id) === dingqueSuit)) return false;

    const counts = new Array(34).fill(0);
    let wilds = 0;
    for (const id of hand) {
      if (id === wildId) wilds += 1;
      else if (id >= 0 && id < 34) counts[id] += 1;
    }

    // 七对 / 龙七对判定
    if (hand.length === 14) {
      let odd = 0;
      let hasFour = false;
      for (let i = 0; i < 34; i++) {
        if (counts[i] % 2 === 1) odd += 1;
        if (counts[i] === 4) hasFour = true;
      }
      if (odd <= wilds && (wilds - odd) % 2 === 0) {
        return { hu: true, type: hasFour ? '龙七对' : '七小对', isPiao: false };
      }
    }

    // 标准 3n + 2 判定（同时记录是否为纯刻子“飘胡/对对胡”）
    for (let i = 0; i < 34; i++) {
      if (counts[i] >= 2) {
        counts[i] -= 2;
        if (canFormMelds(counts, wilds)) {
          const isPiao = checkAllTriplets(counts, wilds);
          counts[i] += 2;
          return { hu: true, type: isPiao ? '对对胡' : '标准胡', isPiao };
        }
        counts[i] += 2;
      } else if (counts[i] === 1 && wilds >= 1) {
        counts[i] -= 1;
        if (canFormMelds(counts, wilds - 1)) {
          const isPiao = checkAllTriplets(counts, wilds - 1);
          counts[i] += 1;
          return { hu: true, type: isPiao ? '对对胡' : '标准胡', isPiao };
        }
        counts[i] += 1;
      }
    }

    if (wilds >= 2 && canFormMelds(counts, wilds - 2)) {
      const isPiao = checkAllTriplets(counts, wilds - 2);
      return { hu: true, type: isPiao ? '对对胡' : '标准胡', isPiao };
    }

    return false;
  }

  /**
   * 完整番数与倍数分析（兼顾 沈阳 / 辽阳 / 四川）
   */
  function analyzeWin(hand, melds, wildId, isSelfDraw, rulesetId = 'shenyang', tingCount = 2, dingqueSuit = null) {
    const res = canHu(hand, wildId, dingqueSuit);
    if (!res) return null;

    const cfg = RULESETS[rulesetId] || RULESETS.shenyang;
    const tags = [];
    let fan = 1; // 基础 1 番

    if (isSelfDraw) {
      tags.push('自摸 +1番');
      fan += 1;
    }

    if (res.type === '龙七对') {
      tags.push('龙七对 +3番');
      fan += 3;
    } else if (res.type === '七小对') {
      tags.push('七小对 +2番');
      fan += 2;
    } else if (res.isPiao) {
      tags.push(rulesetId === 'sichuan' ? '对对胡 +1番' : '飘胡 +2番');
      fan += rulesetId === 'sichuan' ? 1 : 2;
    }

    // 夹胡 / 独听（仅听 1 张牌时）
    if (tingCount === 1 && rulesetId !== 'sichuan') {
      tags.push('夹胡/单吊 +1番');
      fan += 1;
    }

    // 金钩钓（单吊仅剩2张手牌且全是碰杠）
    if (hand.length === 2 && rulesetId === 'sichuan') {
      tags.push('金钩钓 +2番');
      fan += 2;
    }

    // 清一色 / 混一色
    const allTiles = [...hand];
    for (const m of melds) {
      for (let k = 0; k < m.count; k++) allTiles.push(m.tile);
    }
    const nonWild = allTiles.filter((id) => id !== wildId);
    const suits = new Set(nonWild.map((id) => getSuit(id)));
    const hasHonor = suits.has('honor');
    const numSuits = ['wan', 'tong', 'tiao'].filter((s) => suits.has(s)).length;

    if (numSuits === 1 && !hasHonor) {
      tags.push('清一色 +2番');
      fan += 2;
    } else if (numSuits === 1 && hasHonor && rulesetId !== 'sichuan') {
      tags.push('混一色 +1番');
      fan += 1;
    }

    // 门清（无碰无明杠）
    const hasOpenMeld = melds.some((m) => !m.concealed);
    if (!hasOpenMeld && rulesetId === 'shenyang') {
      tags.push('门清 +1番');
      fan += 1;
    }

    // 辽阳/沈阳宝牌或福牌加番
    if (cfg.hasWild && wildId >= 0) {
      const wc = hand.filter((id) => id === wildId).length;
      if (wc > 0) {
        tags.push(`${rulesetId === 'liaoyang' ? '宝牌' : '福牌'}×${wc} +${wc}番`);
        fan += wc;
      }
    }

    // 辽阳中发白喜牌刻子加番
    if (rulesetId === 'liaoyang') {
      const dragonTriplet = [31, 32, 33].some((d) => {
        const inHand = hand.filter((id) => id === d).length >= 3;
        const inMeld = melds.some((m) => m.tile === d);
        return inHand || inMeld;
      });
      if (dragonTriplet) {
        tags.push('喜牌刻 +1番');
        fan += 1;
      }
    }

    // 杠牌加番
    const kongCount = melds.filter((m) => m.count === 4).length;
    if (kongCount > 0) {
      tags.push(`杠牌×${kongCount} +${kongCount}番`);
      fan += kongCount;
    }

    if (tags.length === 0) tags.push('平胡 1番');
    const mult = Math.pow(2, Math.min(6, fan - 1));
    return {
      fan,
      mult,
      tags,
      coins: 40 * mult
    };
  }

  /**
   * 听牌与每张听牌对应番数计算
   */
  function getTingDetails(hand13, melds, wildId, rulesetId, dingqueSuit = null) {
    if (hand13.length % 3 !== 1) return [];
    if (dingqueSuit && hand13.some((id) => getSuit(id) === dingqueSuit)) return [];

    const cfg = RULESETS[rulesetId] || RULESETS.shenyang;
    const maxId = cfg.hasHonors ? 34 : 27;
    const rawWins = [];
    for (let t = 0; t < maxId; t++) {
      if (dingqueSuit && getSuit(t) === dingqueSuit) continue;
      if (canHu([...hand13, t], wildId, dingqueSuit)) rawWins.push(t);
    }

    return rawWins.map((t) => {
      const info = analyzeWin([...hand13, t], melds, wildId, false, rulesetId, rawWins.length, dingqueSuit);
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
    // 四川定缺：有缺门牌优先打出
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
      const tings = getTingDetails(rest, melds, wildId, rulesetId, dingqueSuit);
      if (tings.length > bestScore) {
        bestScore = tings.length;
        bestTile = t;
      }
    }
    if (bestTile !== -1 && bestScore > 0) return bestTile;

    // 评估孤张分值
    const counts = new Array(34).fill(0);
    for (const id of hand) {
      if (id >= 0 && id < 34) counts[id] += 1;
    }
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
      } else {
        val -= 4;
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
    createDeck,
    sortHand,
    canHu,
    analyzeWin,
    getTingDetails,
    pickRecommendedDingque,
    chooseAIDiscard
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
  else root.MJEngine = exported;
})(typeof globalThis !== 'undefined' ? globalThis : this);
