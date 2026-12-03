/**
 * 长图生成模块：把菜谱详情绘制成一张完整长图（ES5 兼容）
 * 输出：base64 PNG（data:image/png;base64,...）
 *
 * 用法：XH_LONGIMAGE.render(detail, ingredients, cb, fail)
 *   detail: 后端返回的菜谱详情对象
 *   ingredients: [{isGroup,name,amount}] 用料数组（来自 allIngredients）
 */
(function (global) {
  'use strict';

  var W = 750;              // 画布宽（设计基准）
  var PAD = 40;             // 左右内边距
  var FONT = '"PingFang SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif';
  var C = {
    primary: '#FF6B35',
    primaryDark: '#E8521B',
    accent: '#FFB03A',
    text: '#2B2723',
    text2: '#8C857D',
    bg: '#F8F6F3',
    card: '#FFFFFF',
    line: '#EFECE6',
    tipBg: '#FFF5E6'
  };

  // 图片缓存：url -> image（跨Origin）
  function loadImage(url, cb) {
    if (!url) { cb(null); return; }
    var img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = function () { cb(img); };
    img.onerror = function () { cb(null); };
    img.src = url;
  }

  // 预加载所有图片（封面 + 步骤图）
  function preloadImages(detail, cb) {
    var urls = [];
    if (detail.img) urls.push(detail.img);
    var steps = detail.steps || [];
    for (var i = 0; i < steps.length; i++) {
      if (steps[i].img && urls.indexOf(steps[i].img) < 0) urls.push(steps[i].img);
    }
    var map = {}, left = urls.length, done = false;
    if (!left) { cb(map); return; }
    for (var j = 0; j < urls.length; j++) {
      (function (u) {
        loadImage(u, function (img) {
          if (done) return;
          map[u] = img;
          left--;
          if (left === 0) { cb(map); }
        });
      })(urls[j]);
    }
  }

  // 文本换行：返回行数组（按像素宽度）
  function wrapText(ctx, text, maxWidth) {
    text = String(text || '');
    var lines = [], line = '';
    var paragraphs = text.split(/\n/);
    for (var p = 0; p < paragraphs.length; p++) {
      var chars = paragraphs[p].split('');
      line = '';
      for (var i = 0; i < chars.length; i++) {
        var test = line + chars[i];
        if (ctx.measureText(test).width > maxWidth && line.length > 0) {
          lines.push(line);
          line = chars[i];
        } else {
          line = test;
        }
      }
      lines.push(line);
    }
    return lines;
  }

  // 圆角矩形
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // 绘制主流程（两遍：先测量高度，再绘制）
  function render(detail, ingredients, cb, fail) {
    if (!detail) { if (fail) fail(new Error('无数据')); return; }
    preloadImages(detail, function (imgMap) {
      try {
        var measure = document.createElement('canvas').getContext('2d');
        var H = layout(detail, ingredients, imgMap, measure, null);  // 测量高度
        var canvas = document.createElement('canvas');
        canvas.width = W;
        canvas.height = H;
        var ctx = canvas.getContext('2d');
        // 背景
        ctx.fillStyle = C.bg;
        ctx.fillRect(0, 0, W, H);
        // 正式绘制
        layout(detail, ingredients, imgMap, ctx, H);
        // 用 JPEG 输出（质量 85）：长图体积远小于 PNG，便于保存和传输
        var dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        cb(dataUrl);
      } catch (e) {
        if (fail) fail(e);
      }
    });
  }

  /**
   * layout：既测量又绘制。
   * 当 ctx2 为 null 时只测量返回总高度；否则在 ctx2 上绘制。
   */
  function layout(detail, ingredients, imgMap, ctx, ctx2Height) {
    var draw = ctx2Height !== null;
    var y = 0;
    var innerW = W - PAD * 2;

    function setFont(size, weight) {
      ctx.font = (weight || 400) + ' ' + size + 'px ' + FONT;
    }
    // 画文字（返回占用高度）
    function drawLines(lines, x, top, size, color, lineH, weight) {
      setFont(size, weight);
      ctx.fillStyle = color || C.text;
      ctx.textBaseline = 'top';
      for (var i = 0; i < lines.length; i++) {
        if (draw) ctx.fillText(lines[i], x, top + i * lineH);
      }
      return lines.length * lineH;
    }
    // 画卡片背景
    function card(x, top, w, h) {
      if (!draw) return;
      ctx.fillStyle = C.card;
      roundRect(ctx, x, top, w, h, 20);
      ctx.fill();
    }

    // ===== 顶部封面图 =====
    var coverH = 420;
    var coverImg = imgMap[detail.img];
    if (draw) {
      if (coverImg) {
        // cover 裁剪填充
        var iw = coverImg.width, ih = coverImg.height;
        var scale = Math.max(W / iw, coverH / ih);
        var dw = iw * scale, dh = ih * scale;
        ctx.drawImage(coverImg, (W - dw) / 2, 0, dw, dh);
      } else {
        ctx.fillStyle = C.primary;
        ctx.fillRect(0, 0, W, coverH);
      }
      // 底部渐变遮罩
      var grad = ctx.createLinearGradient(0, coverH * 0.5, 0, coverH);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.65)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, coverH);
      // 菜名
      setFont(44, 700);
      ctx.fillStyle = '#fff';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(detail.name || '', PAD, coverH - 76, innerW);
      // 统计
      setFont(24, 400);
      ctx.fillStyle = 'rgba(255,255,255,.92)';
      var stat = '⏱ ' + (detail.takeTime || '?') + '分钟   🎯 ' + diffTextSafe(detail.difficult) + '   ♡ ' + fmtNumSafe(detail.favorites);
      ctx.fillText(stat, PAD, coverH - 32, innerW);
    }
    y = coverH + 24;

    // ===== 简介卡片 =====
    if (detail.desc) {
      setFont(26, 400);
      var descLines = wrapText(ctx, detail.desc, innerW - 40);
      var descH = 40 + descLines.length * 40 + 24;
      card(PAD, y, innerW, descH);
      if (draw) {
        setFont(28, 700);
        ctx.fillStyle = C.primary;
        ctx.textBaseline = 'top';
        ctx.fillText('📝 菜品简介', PAD + 20, y + 20);
        drawLines(descLines, PAD + 20, y + 68, 26, C.text, 40, 400);
      }
      y += descH + 20;
    }

    // ===== 用料卡片 =====
    if (ingredients && ingredients.length) {
      var rowH = 52, headH = 60;
      var ingsH = headH + ingredients.length * rowH + 24;
      card(PAD, y, innerW, ingsH);
      if (draw) {
        setFont(28, 700);
        ctx.fillStyle = C.primary;
        ctx.textBaseline = 'top';
        ctx.fillText('🥣 用料', PAD + 20, y + 20);
        // 表头
        setFont(22, 600);
        ctx.fillStyle = C.text2;
        ctx.fillText('食材', PAD + 20, y + headH);
        ctx.textAlign = 'right';
        ctx.fillText('用量', PAD + innerW - 20, y + headH);
        ctx.textAlign = 'left';
        ctx.strokeStyle = C.line;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(PAD + 20, y + headH + 30);
        ctx.lineTo(PAD + innerW - 20, y + headH + 30);
        ctx.stroke();
        // 行
        for (var k = 0; k < ingredients.length; k++) {
          var ing = ingredients[k];
          var ry = y + headH + 38 + k * rowH;
          setFont(24, ing.isGroup ? 700 : 400);
          ctx.fillStyle = ing.isGroup ? C.primary : C.text;
          ctx.fillText(ing.isGroup ? '— ' + ing.name + ' —' : ing.name, PAD + 20, ry);
          if (!ing.isGroup) {
            ctx.fillStyle = C.text2;
            ctx.textAlign = 'right';
            // 用量最长显示约 240px，超出加省略号
            setFont(24, 400);
            var amt = String(ing.amount || '');
            while (ctx.measureText(amt).width > 240 && amt.length > 1) {
              amt = amt.substring(0, amt.length - 1);
            }
            if (amt !== String(ing.amount || '')) amt += '…';
            ctx.fillText(amt, PAD + innerW - 20, ry);
            ctx.textAlign = 'left';
            setFont(24, ing.isGroup ? 700 : 400);
          }
        }
      }
      y += ingsH + 20;
    }

    // ===== 做法步骤卡片 =====
    var steps = detail.steps || [];
    if (steps.length) {
      var stepBlockH = 60;
      // 先测量每一步
      var stepLayouts = [];
      for (var s = 0; s < steps.length; s++) {
        setFont(26, 400);
        var textLines = wrapText(ctx, steps[s].text, innerW - 110);
        var stepImg = imgMap[steps[s].img];
        var imgH = 0;
        if (stepImg) {
          imgH = Math.round(stepImg.height / stepImg.width * (innerW - 40));
          if (imgH > 700) imgH = 700;
        }
        var itemH = Math.max(50, textLines.length * 38) + 16 + (imgH ? imgH + 16 : 0) + 16;
        stepLayouts.push({ lines: textLines, img: stepImg, imgH: imgH, h: itemH });
        stepBlockH += itemH;
      }
      stepBlockH += 24;
      card(PAD, y, innerW, stepBlockH);
      if (draw) {
        setFont(28, 700);
        ctx.fillStyle = C.primary;
        ctx.textBaseline = 'top';
        ctx.fillText('👨‍🍳 做法步骤  (共' + steps.length + '步)', PAD + 20, y + 20);
      }
      var sy = y + 60;
      for (var t = 0; t < steps.length; t++) {
        var sl = stepLayouts[t];
        if (draw) {
          // 序号圆
          ctx.fillStyle = C.primary;
          roundRect(ctx, PAD + 20, sy + 2, 40, 40, 20);
          ctx.fill();
          setFont(24, 700);
          ctx.fillStyle = '#fff';
          ctx.textAlign = 'center';
          ctx.fillText(String(steps[t].num), PAD + 40, sy + 9);
          ctx.textAlign = 'left';
          // 步骤文字
          drawLines(sl.lines, PAD + 74, sy + 4, 26, C.text, 38, 400);
          // 步骤图
          if (sl.img) {
            var ix = PAD + 20, iy = sy + Math.max(50, sl.lines.length * 38) + 16;
            ctx.save();
            roundRect(ctx, ix, iy, innerW - 40, sl.imgH, 12);
            ctx.clip();
            ctx.drawImage(sl.img, ix, iy, innerW - 40, sl.imgH);
            ctx.restore();
          }
        }
        sy += sl.h;
      }
      y += stepBlockH + 20;
    }

    // ===== 小贴士 =====
    if (detail.tip) {
      setFont(26, 400);
      var tipLines = wrapText(ctx, detail.tip, innerW - 60);
      var tipH = 48 + tipLines.length * 40 + 24;
      if (draw) {
        ctx.fillStyle = C.tipBg;
        roundRect(ctx, PAD, y, innerW, tipH, 16);
        ctx.fill();
        setFont(28, 700);
        ctx.fillStyle = C.accent;
        ctx.textBaseline = 'top';
        ctx.fillText('💡 小贴士', PAD + 20, y + 16);
        drawLines(tipLines, PAD + 20, y + 60, 26, C.text, 40, 400);
      }
      y += tipH + 20;
    }

    // ===== 页脚 =====
    y += 20;
    if (draw) {
      setFont(22, 400);
      ctx.fillStyle = C.text2;
      ctx.textAlign = 'center';
      ctx.fillText('— 菜谱大全 · 内部使用 —', W / 2, y);
      ctx.textAlign = 'left';
    }
    y += 50;

    return Math.ceil(y);
  }

  // 工具：安全 diffText / fmtNum（与 app.js 一致）
  function diffTextSafe(d) { var m = { '0': '简单', '1': '中等', '2': '进阶' }; return m[String(d)] || '简单'; }
  function fmtNumSafe(n) { n = Number(n) || 0; return n >= 10000 ? (n / 10000).toFixed(1) + '万' : String(n); }

  global.XH_LONGIMAGE = { render: render };
})(window);
