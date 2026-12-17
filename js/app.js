/* ============================================================
   FitDay —— 主逻辑：状态 / 路由 / 训练执行 / 提醒 / 弹层
   ============================================================ */

(function () {
  "use strict";

  const $ = s => document.querySelector(s);
  const store = {
    load() { try { return JSON.parse(localStorage.getItem("fitday_state") || "null"); } catch (e) { return null; } },
    save() {
      try {
        localStorage.setItem("fitday_state", JSON.stringify(App.S));
        return true;
      } catch (e) { return false; }
    }
  };

  const App = window.App = {
    S: null,
    stack: [],

    /* ---------- 主题 ---------- */
    applyTheme(id) {
      const themes = ["tangerine", "nailong", "baby", "sponge", "ocean", "dopamine", "duck", "peach", "night"];
      const t = themes.indexOf(id) >= 0 ? id : "tangerine";
      document.documentElement.setAttribute("data-theme", t);
      const mc = { tangerine: "#FF7A3D", nailong: "#F5A800", baby: "#FF9EB5", sponge: "#F0B820", ocean: "#FF7A45", dopamine: "#FF5DA2", duck: "#12B886", peach: "#F06692", night: "#9F8CFF" }[t];
      const meta = document.querySelector('meta[name=theme-color]');
      if (meta) meta.setAttribute("content", mc);
    },
    applyFont(sz) {
      const v = ["small", "std", "mid", "large", "xlarge"].indexOf(sz) >= 0 ? sz : "std";
      if (v === "std") document.documentElement.removeAttribute("data-fs");
      else document.documentElement.setAttribute("data-fs", v);
    },

    /* ---------- 日期工具 ---------- */
    dayKey(d) {
      const p = n => (n < 10 ? "0" + n : "" + n);
      return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
    },
    todayKey() { return this.dayKey(new Date()); },
    todayLog() {
      const k = this.todayKey();
      if (!this.S.logs[k]) this.S.logs[k] = {};
      return this.S.logs[k];
    },
    weekdayIdx() { const d = new Date().getDay(); return d === 0 ? 6 : d - 1; },
    dayPlan(wd) {
      return (this.S.trainingOverrides || {})[wd] || this.S.plan.week[wd];
    },
    trainingPlan() {
      const plan = this.S.plan;
      const week = plan.week.map(day => this.dayPlan(day.wd));
      const daysPerWeek = week.filter(day => day.type === "strength").length;
      const splitName = String(plan.splitName || "训练计划").replace(/^女生三分化/, "三分化");
      return { ...plan, week, daysPerWeek, splitName };
    },
    rangeLogs(n) {
      const out = [];
      for (let i = n - 1; i >= 0; i--) {
        const d = new Date(); d.setDate(d.getDate() - i);
        out.push(this.S.logs[this.dayKey(d)] || null);
      }
      return out;
    },
    recentWorkouts(limit, through = this.todayKey(), before = null) {
      const result = [];
      const seen = new Set();
      const dates = Object.keys(this.S.logs)
        .filter(date => date <= through && (!before || date < before)).sort().reverse();
      for (const date of dates) {
        const workouts = this.S.logs[date]?.workouts || [];
        for (let i = workouts.length - 1; i >= 0; i--) {
          const workout = workouts[i];
          const name = typeof workout.name === "string" ? workout.name.trim() : "";
          if (!name || seen.has(name)) continue;
          seen.add(name);
          result.push({ date, workout });
          if (result.length === limit) return result;
        }
      }
      return result;
    },
    previousWorkout(before = this.todayKey()) {
      return this.recentWorkouts(1, this.todayKey(), before)[0] || null;
    },
    previousMeals(before = this.todayKey()) {
      const meals = ["早餐", "午餐", "晚餐", "加餐"];
      const result = new Map();
      const dates = Object.keys(this.S.logs).filter(date => date < before).sort().reverse();
      for (const date of dates) {
        const entries = this.S.logs[date]?.diet || [];
        for (const meal of meals) {
          if (result.has(meal)) continue;
          const items = entries.filter(entry => entry.meal === meal && foodGrams(entry.g));
          if (items.length) result.set(meal, { date, items });
        }
        if (result.size === meals.length) break;
      }
      return result;
    },
    streakObj() {
      const days = window.FitEngine.computeStreak(this.S.logs, this.S.plan);
      const keys = Object.keys(this.S.logs).sort().reverse();
      let train = 0;
      for (let i = 0; i < keys.length; i++) {
        const l = this.S.logs[keys[i]];
        if ((l.workouts || []).length) train++;
        else if (i === 0 && keys[i] === this.todayKey()) continue;
        else break;
      }
      return { days, trainStreak: train };
    },
    guessMeal() {
      const h = new Date().getHours();
      return h < 10 ? "早餐" : h < 14 ? "午餐" : h < 21 ? "晚餐" : "加餐";
    },

    /* ---------- 路由 ---------- */
    view: "home", param: null,
    navigate(view, param, push) {
      if (push !== false && this.view && this.view !== view) this.stack.push({ view: this.view, param: this.param });
      if (push === false) this.stack = [];
      this.view = view; this.param = param;
      this.render();
    },
    back() {
      const prev = this.stack.pop();
      if (prev) { this.view = prev.view; this.param = prev.param; this.render(); }
      else this.navigate("home", null, false);
    },
    tabbarViews: ["home", "fitness", "diet", "calendar", "me"],

    render() {
      const S = this.S, V = window.Views;
      const appEl = $("#app");
      let html = "";
      if (!S.profile || !S.plan || !S.obDone) html = V.onboard(S.ui.obData, S.ui.obStep);
      else {
        switch (this.view) {
          case "home": html = V.home(); break;
          case "plan": html = V.planView(); break;
          case "fitness": html = V.fitness(); break;
          case "course": html = V.course(this.param); break;
          case "exercise": html = V.exercise(this.param); break;
          case "diet": html = V.diet(); break;
          case "water": html = V.water(); break;
          case "calendar": html = V.calendar(); break;
          case "report": html = V.report(); break;
          case "coach": html = V.coach(); break;
          case "album": html = V.album(); break;
          case "achievements": html = V.achievements(); break;
          case "weeklyReport": html = V.weeklyReport(); break;
          case "func_videos": html = V.func_training_videos(); break;
          case "me": html = V.me(); break;
          default: html = V.home();
        }
      }
      document.documentElement.setAttribute("data-focus", S.obDone ? Growth.mode() : "full");
      appEl.innerHTML = html;
      appEl.scrollTop = 0;
      const showBar = S.profile && S.obDone && this.tabbarViews.indexOf(this.view) >= 0;
      $("#tabbar").classList.toggle("hidden", !showBar);
      document.querySelectorAll("#tabbar .tab").forEach(t => t.classList.toggle("on", t.dataset.nav === this.view));
      if (this.view === "coach") { const cl = $("#chat-list"); if (cl) cl.scrollTop = cl.scrollHeight; }
    },

    /* ---------- 弹层 ---------- */
    toast(msg, big) {
      const t = $("#toast");
      t.textContent = msg;
      t.classList.remove("hidden");
      t.classList.toggle("big", !!big);
      clearTimeout(this._tt);
      this._tt = setTimeout(() => t.classList.add("hidden"), big ? 3200 : 2400);
    },
    showSheet(html) {
      const sheet = $("#sheet");
      sheet.innerHTML = html;
      $("#sheetwrap").classList.remove("hidden");
      sheet.scrollTop = 0;
    },
    closeSheet() {
      Growth.clear();
      this.quickWorkout = null;
      window.FitUI.foodSheet = null;
      $("#sheetwrap").classList.add("hidden");
    },
    showModal(html) { $("#modal").innerHTML = html; $("#modalwrap").classList.remove("hidden"); },
    closeModal() {
      $("#modalwrap").classList.add("hidden");
      if (WO?.resumeOnModalClose) {
        WO.resumeOnModalClose = false;
        setWorkoutPaused(false);
      }
    },

    /* ---------- 声音 ---------- */
    beep(times) {
      if (!this.S.settings.sound) return;
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!this._ac) this._ac = new AC();
        const ac = this._ac;
        if (ac.state === "suspended") ac.resume();
        for (let i = 0; i < (times || 2); i++) {
          const o = ac.createOscillator(), g = ac.createGain();
          o.type = "sine"; o.frequency.value = i % 2 ? 660 : 880;
          const t0 = ac.currentTime + i * 0.22;
          g.gain.setValueAtTime(0.001, t0);
          g.gain.exponentialRampToValueAtTime(0.22, t0 + 0.02);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.18);
          o.connect(g); g.connect(ac.destination);
          o.start(t0); o.stop(t0 + 0.2);
        }
      } catch (e) { }
    },

    /* ---------- 提醒 ---------- */
    notify(msg, force) {
      this.toast(msg, true);
      this.beep(2);
      try {
        if (force || document.hidden || true) {
          if (window.Notification && Notification.permission === "granted") {
            new Notification("FitDay 燃动日记", { body: msg, icon: "icons/icon.svg" });
          }
        }
      } catch (e) { }
    },
    askNotifPermission() {
      try { if (window.Notification && Notification.permission === "default") Notification.requestPermission(); } catch (e) { }
    },
    checkReminders() {
      const S = App.S;
      if (!S || !S.profile || !S.settings.remind) return;
      const now = new Date();
      const hm = (now.getHours() < 10 ? "0" : "") + now.getHours() + ":" + (now.getMinutes() < 10 ? "0" : "") + now.getMinutes();
      const dk = App.todayKey();
      if (!S.fired[dk]) S.fired[dk] = {};
      const fired = S.fired[dk];
      const fire = (key, msg) => {
        if (fired[key]) return;
        /* 只在当前分钟的前后70秒内触发，避免补弹一整天 */
        fired[key] = true;
        store.save();
        App.notify(msg);
      };
      const wd = App.weekdayIdx();
      const plan = S.plan;
      if (Growth.mode()==="full" && S.settings.water) plan.waterSlots.forEach(sl => {
        if (sl.time === hm) fire("water-" + sl.time, "该喝水啦💧 补充" + sl.ml + "ml，让身体保持最佳状态");
      });
      if (S.settings.train) {
        const dp = Growth.current();
        if (dp && (dp.type === "strength" || dp.type === "cardio") && dp.time === hm) {
          const cyc = App.cyc();
          if (cyc && cyc.isPeriod && cyc.periodDay <= 2)
            fire("train", "🌸 生理期第" + cyc.periodDay + "天：今天建议散步/拉伸就好，想动再来一节舒缓课");
          else
            fire("train", "该训练了💪 今天是【" + dp.title + "】(" + dp.time + ")，动起来！");
        }
      }
      if (Growth.mode()==="full" && S.settings.meal) plan.meals.forEach(m => {
        if (m.time === hm) fire("meal-" + m.name, "记得记录" + m.name + "饮食🍎 目标约" + m.kcal + "kcal");
      });
      if (S.settings.sleep && plan.sleepTime === hm) fire("sleep", "睡前回顾一下今天的打卡吧🌙 早睡才能睡出好状态");
    },

    /* ---------- 打卡/记录 ---------- */
    /* 生理期上下文（供训练入口拦截） */
    cyc() { return window.FitEngine.cycleInfo ? window.FitEngine.cycleInfo(this.S) : null; },
    /* 训练前检查：生理期前3天提示切换舒缓模式 */
    periodGate(goOn, gentleId) {
      const cyc = this.cyc();
      if (!cyc || !cyc.isPeriod || cyc.periodDay > 3) { goOn(); return; }
      const day = cyc.periodDay;
      this.showModal(`<h4>🌸 生理期第${day}天</h4>
        <div class="mp">今天身体在敏感期，高强度力量/跳跃训练容易加重不适。建议换成舒缓拉伸课，或者视状态继续。</div>
        <div class="mbtns"><button class="btn ghost" data-action="closeModal">再想想</button>
        ${gentleId ? `<button class="btn" data-action="startCourse|${gentleId}">练舒缓课 🧘</button>` : ""}
        <button class="btn ghost" data-action="goOnTrain">照常训练</button></div>`);
      this._goOn = goOn;
    },
    logWorkout(courseId, name, min, kcal, tag, day, details = {}) {
      if (min < 1) return false;
      const key = details.date || this.todayKey();
      const log = this.S.logs[key] || (this.S.logs[key] = {});
      const previous = log.workouts;
      const laterEntry = details.manual && key !== this.todayKey();
      const workout = {
        courseId, name, min: Math.round(min), kcal: Math.round(kcal), tag: tag || "运动",
        day: day == null ? this.weekdayIdx() : day, t: laterEntry ? null : new Date().toTimeString().slice(0, 5),
        manual: !!details.manual, note: details.note || ""
      };
      if (details.moves?.length) workout.moves = details.moves;
      log.workouts = [...(previous || []), workout];
      if (store.save()) return true;
      if (previous) log.workouts = previous;
      else delete log.workouts;
      return false;
    },
    lastStrengthMove(key) {
      const dates = Object.keys(this.S.logs).filter(date => date <= this.todayKey()).sort().reverse();
      for (const date of dates) {
        const workouts = this.S.logs[date]?.workouts || [];
        for (let i = workouts.length - 1; i >= 0; i--) {
          const moves = workouts[i].moves;
          if (!Array.isArray(moves)) continue;
          const sets = moves.filter(move => move.key === key).flatMap(move => move.sets || []);
          if (sets.length) return { date, sets };
        }
      }
      return null;
    },
    /* 从分化课表开始某个力量日 */
    startPlanDay(wd, d = this.dayPlan(wd)) {
      if (!d || d.type !== "strength") return;
      const go = () => {
        App.closeModal();
        const course = {
          id: (d.custom ? "custom_" : "split_") + wd, name: d.title, type: "strength", custom: d.custom,
          blocks: d.exercises,
          warmup: d.custom ? [] : [{ ex: "jumping_jack", sec: 180 }, { ex: "squat", sec: 60 }],
          cooldown: d.custom ? [] : (d.stretches || ["quad_stretch", "hamstring_stretch"]).map(id => ({ ex: id, sec: 45 }))
        };
        const focus = window.FitEngine.FOCUS_META[d.focus] || {};
        startCourseObj(course, d.custom ? "自定义" : focus.short || "力量", wd);
      };
      this.periodGate(go, "w17_period_flow");
    },
    seedCoach() {
      const S = this.S;
      const streak = this.streakObj();
      const tips = window.FitEngine.coachDaily(this.todayLog(), this.trainingPlan(), S.profile, streak, this.cyc());
      S.coachMsgs = [
        { role: "ai", text: "你好，我是你的 AI 健康教练🔥 我看过你今天的记录了，先说重点：" },
        { role: "ai", text: tips.map(t => t.icon + " " + t.text).join("\n") },
        { role: "ai", text: "下面可以问我：今天吃什么？今天练什么？为什么不掉秤？怎么增肌？生理期怎么练？" }
      ];
      store.save();
    },

    /* ---------- 海报 ---------- */
    makePoster() {
      const S = this.S;
      const streak = this.streakObj();
      const range = this.rangeLogs(30);
      let trainCnt = 0, trainMin = 0, fullDays = 0;
      range.forEach(l => {
        if (!l) return;
        if ((l.workouts || []).length) { trainCnt++; trainMin += l.workouts.reduce((a, b) => a + b.min, 0); }
        if (window.FitEngine.dayStatus(l, S.plan).full) fullDays++;
      });
      const hist = window.FitEngine.weightHistory(S.logs);
      const wTxt = hist.length >= 2 ? hist[0].w + " → " + hist[hist.length - 1].w + " kg" : (S.profile.weight + " kg");
      try {
        const cv = document.createElement("canvas");
        cv.width = 750; cv.height = 1000;
        const x = cv.getContext("2d");
        const grad = x.createLinearGradient(0, 0, 0, 1000);
        grad.addColorStop(0, "#FFF1E6"); grad.addColorStop(0.4, "#FAFBFF"); grad.addColorStop(1, "#F3F0FF");
        x.fillStyle = grad; x.fillRect(0, 0, 750, 1000);
        const og = x.createLinearGradient(0, 0, 750, 300);
        og.addColorStop(0, "#FF9A5A"); og.addColorStop(1, "#FF7A3D");
        x.fillStyle = og; x.fillRect(0, 0, 750, 10);
        x.fillStyle = "#FF7A3D"; x.font = "800 54px sans-serif";
        x.fillText("FitDay", 60, 120);
        x.fillStyle = "#2B2F3A"; x.font = "700 30px sans-serif";
        x.fillText("燃动日记 · 成长报告", 60, 170);
        x.fillStyle = "#8A90A3"; x.font = "400 22px sans-serif";
        x.fillText(new Date().toLocaleDateString("zh-CN") + " · 近30天", 60, 210);
        const rows = [
          ["🔥", "连续打卡", streak.days + " 天"],
          ["🏃", "完成训练", trainCnt + " 次 · " + trainMin + " 分钟"],
          ["✨", "三环全亮", fullDays + " 天"],
          ["⚖", "体重记录", wTxt],
          ["💧", "每日饮水", S.plan.water + " ml"]
        ];
        rows.forEach((r, i) => {
          const y = 300 + i * 108;
          x.fillStyle = "#FFFFFF";
          x.beginPath();
          if (x.roundRect) x.roundRect(60, y - 58, 630, 88, 22); else x.rect(60, y - 58, 630, 88);
          x.fill();
          x.strokeStyle = "#F0E4DC"; x.lineWidth = 2; x.stroke();
          x.font = "400 40px sans-serif"; x.fillText(r[0], 90, y + 8);
          x.fillStyle = "#8A90A3"; x.font = "400 24px sans-serif"; x.fillText(r[1], 160, y - 4);
          x.fillStyle = "#2B2F3A"; x.font = "800 30px sans-serif"; x.fillText(r[2], 160, y + 30);
        });
        x.fillStyle = "#8A90A3"; x.font = "400 24px sans-serif";
        x.fillText("每一天的坚持，都在塑造更好的自己。", 60, 900);
        x.fillStyle = "#C2C7D6"; x.font = "400 18px sans-serif";
        x.fillText("由 FitDay 燃动日记生成 · Start Today, Become Better.", 60, 944);
        /* 右下角二维码：扫码即开同款 App */
        try {
          const qr = qrcode(0, "M");
          qr.addData("https://xyxmagicbook.github.io/fitday/");
          qr.make();
          const qc = document.createElement("canvas");
          const qn = qr.getModuleCount();
          const qs = 3.2;
          qc.width = qc.height = qn * qs + 16;
          const qx = qc.getContext("2d");
          qx.fillStyle = "#FFFFFF"; qx.fillRect(0, 0, qc.width, qc.height);
          qx.fillStyle = "#2B2F3A";
          for (let r = 0; r < qn; r++) for (let c = 0; c < qn; c++) if (qr.isDark(r, c)) qx.fillRect(c * qs + 8, r * qs + 8, qs, qs);
          x.drawImage(qc, 750 - 24 - qc.width, 890);
          x.fillStyle = "#8A90A3"; x.font = "600 18px sans-serif"; x.textAlign = "center";
          x.fillText("扫码免费开同款", 750 - 24 - qc.width / 2, 890 + qc.height + 20);
          x.textAlign = "left";
        } catch (e) { }
        const url = cv.toDataURL("image/png");
        App.showModal(`<h4>🖼 成长海报已生成</h4>
          <img src="${url}" style="width:100%;border-radius:14px;margin-bottom:14px">
          <a class="btn" href="${url}" download="fitday-report.png" style="text-decoration:none">保存/分享海报</a>
          <button class="btn ghost" data-action="closeModal" style="margin-top:10px">关闭</button>`);
      } catch (e) {
        App.toast("海报生成失败：" + e.message);
      }
    }
  };

  /* ============================================================
     训练执行引擎
     ============================================================ */
  let WO = null, woTimer = null;

  function buildSteps(course) {
    const steps = [];
    if (course.type === "circuit") {
      (course.warmup || []).forEach(b => steps.push({ phase: "work", ex: b.ex, sec: b.sec || 60, label: "热身" }));
      for (let r = 1; r <= (course.rounds || 1); r++)
        course.main.forEach(b => {
          steps.push({ phase: "work", ex: b.ex, sec: b.work, label: "第" + r + "/" + course.rounds + "轮" });
          steps.push({ phase: "rest", ex: b.ex, sec: b.rest, label: "第" + r + "/" + course.rounds + "轮" });
        });
      (course.cooldown || []).forEach(b => steps.push({ phase: "work", ex: b.ex, sec: b.sec || 45, label: "放松" }));
    } else if (course.type === "guide") {
      (course.segments || []).forEach(s => steps.push({ phase: "work", ex: s.ex, sec: s.min * 60, label: s.name }));
    } else { /* single */
      for (let r = 1; r <= 3; r++) {
        steps.push({ phase: "work", ex: course.singleEx, sec: 40, label: "第" + r + "/3组" });
        steps.push({ phase: "rest", ex: course.singleEx, sec: 20, label: "第" + r + "/3组" });
      }
    }
    return steps;
  }

  function startCourseObj(course, tag, wd) {
    if (!course) return;
    if (App.S.workoutDraft) {
      App.showModal(`<h4>还有一场训练待继续</h4><div class="mp">${window.Views.esc(App.S.workoutDraft.course.name)}</div>
        <div class="mbtns"><button class="btn ghost" data-action="closeModal">返回</button>
        <button class="btn" data-action="woResume">继续训练</button></div>`);
      return;
    }
    clearInterval(woTimer);
    const steps = course.type === "strength" ? [] : buildSteps(course);
    WO = {
      mode: course.type === "strength" ? "strength" : "timer",
      course, steps, idx: 0,
      remain: steps.length ? steps[0].sec : 0,
      total: steps.reduce((a, b) => a + b.sec, 0),
      elapsed: 0, activeSeconds: 0, paused: false, done: false,
      tag: tag || null, wd: wd == null ? App.weekdayIdx() : wd,
      setsDone: course.type === "strength" ? course.blocks.map(b => Array(b.sets).fill(false)) : null,
      setDetails: course.type === "strength" ? course.blocks.map(b => Array(b.sets).fill(null)) : null,
      lifts: course.type === "strength" ? course.blocks.map(() => ({ weight: "", reps: "" })) : null,
      strengthBlock: 0,
      rest: null
    };
    App.S.workoutDraft = WO;
    checkpointWorkout();
    openWO();
    if (WO) woTimer = setInterval(woTick, 1000);
  }

  function startCourseById(id) {
    const c = window.findCourse(id);
    if (!c) return;
    const go = () => {
      App.closeModal();
      const CAT_TAG = { beginner: "跟练", fatloss: "HIIT", shape: "塑形", muscle: "力量", cardio: "有氧", recovery: "拉伸", gentle: "舒缓" };
      startCourseObj(c, CAT_TAG[c.cat] || "运动", App.weekdayIdx());
    };
    if (c.type === "strength" || c.cat === "fatloss") App.periodGate(go, "w17_period_flow");
    else go();
  }

  /* 训练中看真人示范（暂停计时） */
  function exVideoModal(exId) {
    const ex = window.findEx(exId);
    if (!ex) return;
    if (WO && !WO.paused) {
      setWorkoutPaused(true);
      WO.resumeOnModalClose = true;
    }
    const v = window.findExVideo ? window.findExVideo(exId) : null;
    const body = v && v.bvid
      ? `<div class="video-card"><iframe src="${window.biliEmbed(v.bvid)}" scrolling="no" frameborder="no" allowfullscreen="true" sandbox="allow-scripts allow-same-origin allow-presentation" referrerpolicy="no-referrer"></iframe>
         <div class="video-meta"><span class="vm-title">📺 ${ex.name} · 真人示范</span></div></div>`
      : `<div class="video-card video-empty"><div class="ve-tip">🎬 「${ex.name}」暂无精选视频</div>
         <a class="vid-btn bili" href="${window.biliSearch(ex.name + " 标准动作 教学")}" target="_blank" rel="noopener"><i>📺</i>去B站搜「${ex.name}」教学</a></div>`;
    App.showModal(`<h4>📹 ${ex.name} · 真人示范</h4>${body}
      <div class="mbtns" style="margin-top:10px"><button class="btn" data-action="closeModal">关闭示范</button></div>`);
  }

  function startSingleEx(id) {
    const ex = window.findEx(id);
    if (!ex) return;
    clearInterval(woTimer);
    WO = {
      mode: "timer",
      course: { id: null, name: "单独练习 · " + ex.name, singleEx: id, type: "single" },
      steps: buildSteps({ singleEx: id, type: "single" }),
      idx: 0, remain: 40, total: 6 * 60, elapsed: 0, paused: false, done: false, rest: null
    };
    openWO();
    woTimer = setInterval(woTick, 1000);
  }

  function woCur() { return WO && WO.steps[WO.idx]; }
  function woEx(id) { return window.findEx(id); }

  function openWO() {
    let el = $("#wo");
    if (!el) {
      el = document.createElement("div");
      el.id = "wo"; el.className = "workout";
      $("#frame").appendChild(el);
    }
    el.classList.remove("hidden");
    renderWOMain();
  }
  function checkpointWorkout(notify = true) {
    if (store.save()) return true;
    if (notify) App.toast("训练进度暂未保存，请检查设备存储空间");
    return false;
  }

  function resumeWorkout() {
    if (!App.S.workoutDraft) return;
    App.closeModal();
    WO = App.S.workoutDraft;
    WO.resumeOnModalClose = false;
    if (WO.rest && !WO.rest.remain) WO.rest = null;
    if (WO.rest) WO.rest.deadline = Date.now() + WO.rest.remain * 1000;
    WO.paused = false;
    checkpointWorkout();
    clearInterval(woTimer);
    openWO();
    if (WO) woTimer = setInterval(woTick, 1000);
  }

  function suspendWorkout() {
    if (!WO) return;
    setWorkoutPaused(true);
    WO.resumeOnModalClose = false;
    if (!checkpointWorkout()) return;
    App.closeModal();
    closeWO();
    App.toast("进度已保存，可从首页继续");
  }

  function closeWO() {
    clearInterval(woTimer); woTimer = null;
    const el = $("#wo"); if (el) el.classList.add("hidden");
    WO = null;
    App.render();
  }

  function woTick() {
    if (!WO || document.hidden) return;
    if (WO.mode === "strength") {
      if (!WO.paused) {
        WO.activeSeconds++;
        if (WO.activeSeconds % 5 === 0) checkpointWorkout(false);
      }
      if (WO.rest && !WO.paused) {
        WO.rest.remain = remainingRest(WO.rest);
        if (WO.rest.remain === 0) endStrengthRest(true);
        else updateRestUI();
      }
      return;
    }
    if (WO.paused || WO.done) return;
    const cur = woCur();
    if (!cur) return;
    WO.remain--; WO.elapsed++;
    if (WO.elapsed % 5 === 0 && WO.remain > 0) checkpointWorkout(false);
    if (WO.remain <= 0) {
      if (cur.phase === "work") App.beep(1);
      advanceStep();
    } else updateTimerUI();
  }

  function remainingRest(rest) {
    return Math.max(0, Math.ceil((rest.deadline - Date.now()) / 1000));
  }

  function endStrengthRest(ring) {
    WO.rest = null;
    WO.paused = false;
    if (ring) App.beep(3);
    checkpointWorkout();
    renderWOMain();
  }

  function setWorkoutPaused(paused) {
    if (!WO || WO.paused === paused) return;
    if (WO.rest) {
      if (paused) {
        WO.rest.remain = remainingRest(WO.rest);
        if (!WO.rest.remain) { endStrengthRest(true); return; }
      } else {
        WO.rest.deadline = Date.now() + WO.rest.remain * 1000;
      }
    }
    WO.paused = paused;
    checkpointWorkout();
    renderWOMain();
  }

  function currentStrengthSet() {
    const focus = WO.strengthBlock;
    const b = WO.setsDone[focus]?.includes(false) ? focus : WO.setsDone.findIndex(sets => sets.includes(false));
    return b < 0 ? null : { b, s: WO.setsDone[b].indexOf(false) };
  }

  function workoutSwapOptions(index, equip) {
    if (WO?.mode !== "strength" || !WO.setsDone[index]?.length || WO.setsDone[index].some(Boolean)) return [];
    return window.exerciseAlternatives(WO.course.blocks[index].ex, equip);
  }

  function openWorkoutSwap(index, equip = "all") {
    const options = workoutSwapOptions(index);
    if (!options.length) return;
    const V = window.Views;
    const block = WO.course.blocks[index];
    const choices = workoutSwapOptions(index, equip);
    const filters = [{ id: "all", name: "全部" }, ...window.EX_EQUIPMENT.filter(item =>
      options.some(exercise => item.match.test(exercise.equip)))];
    App.showSheet(`<div class="grab"></div>
      <div class="editor-heading"><h3>替换动作</h3><button class="editor-close" data-action="closeSheet" aria-label="关闭">×</button></div>
      <p class="small workout-swap-note">${V.esc(block.name || woEx(block.ex)?.name)} · 仅本次 · 保留 ${block.sets} 组</p>
      <div class="chips" aria-label="可用器械">${filters.map(item => `<button class="chip ${item.id === equip ? "on" : ""}" aria-pressed="${item.id === equip}" data-action="woSwapFilter" data-b="${index}" data-equip="${item.id}">${item.name}</button>`).join("")}</div>
      <div class="workout-swap-list">${choices.map(exercise => `<button class="workout-swap-option" data-action="woSwapApply" data-b="${index}" data-id="${exercise.id}">
        <span><b>${V.esc(exercise.name)}</b><small>${V.esc(exercise.equip)} · ${V.esc(exercise.target[0])}${exercise.level >= 2 ? " · 难度 " + exercise.level : ""}</small></span>
        <span aria-hidden="true">›</span>
      </button>`).join("")}</div>
      <p class="small workout-swap-note">换动作后可重新填重量和实际次数。</p>`);
  }

  function swapWorkoutMove(index, id) {
    const exercise = workoutSwapOptions(index).find(option => option.id === id);
    if (!exercise) return App.toast("这个动作已开始，或选项已失效");
    const { course, strengthBlock } = WO;
    const previousLift = WO.lifts[index];
    WO.course = { ...course, blocks: course.blocks.map((block, position) => position === index
      ? { ...block, ex: exercise.id, name: exercise.name } : block) };
    WO.lifts[index] = { weight: "", reps: "" };
    WO.strengthBlock = index;
    if (!checkpointWorkout()) {
      WO.course = course;
      WO.lifts[index] = previousLift;
      WO.strengthBlock = strengthBlock;
      return;
    }
    App.closeSheet();
    const body = $("#wo .wo-body");
    if (body) body.scrollTop = 0;
    renderWOMain();
    App.toast("本次已换成" + exercise.name);
  }

  function workoutMoveKey(block) {
    return block.ex || "custom:" + block.name.trim().normalize("NFKC").toLowerCase();
  }

  function collectWorkoutMoves() {
    return WO.course.blocks.flatMap((block, index) => {
      const sets = WO.setsDone[index].flatMap((done, setIndex) => done
        ? [{ weight: null, reps: null, ...WO.setDetails[index][setIndex], number: setIndex + 1 }] : []);
      const name = block.name || woEx(block.ex)?.name || block.ex;
      return sets.length ? [{ key: workoutMoveKey(block), name, sets }] : [];
    });
  }

  function markStrengthSet(b, s, fromMain) {
    if (!WO || WO.mode !== "strength" || typeof WO.setsDone[b]?.[s] !== "boolean") return;
    if (fromMain && (WO.rest || WO.setsDone[b][s])) return;
    const marks = WO.setsDone[b];
    let record = null;
    if (!marks[s] && fromMain) {
      const lift = WO.lifts[b];
      const weight = lift.weight === "" ? null : Number(lift.weight);
      const reps = lift.reps === "" ? null : Number(lift.reps);
      if (weight !== null && (!Number.isFinite(weight) || weight < 0)) return App.toast("请输入有效重量（kg）");
      if (reps !== null && (!Number.isSafeInteger(reps) || reps <= 0)) return App.toast("实际次数须为正整数");
      record = { weight, reps };
    }
    marks[s] = !marks[s];
    WO.setDetails[b][s] = record;
    WO.strengthBlock = b;
    if (marks[s]) {
      if (allSetsDone()) { finishWO(); return; }
      const sec = WO.course.blocks[b].rest ?? 60;
      WO.rest = sec > 0 ? { b, s, sec, remain: sec, deadline: Date.now() + sec * 1000 } : null;
      WO.paused = false;
      App.beep(1);
    } else if (WO.rest?.b === b && WO.rest.s === s) {
      WO.rest = null;
      WO.paused = false;
    }
    const body = fromMain && $("#wo .wo-body");
    if (body) body.scrollTop = 0;
    checkpointWorkout();
    renderWOMain();
  }

  function advanceStep(auto) {
    if (!WO) return;
    WO.idx++;
    if (WO.idx >= WO.steps.length) { finishWO(); return; }
    WO.remain = WO.steps[WO.idx].sec;
    checkpointWorkout();
    renderWOMain();
  }

  function allSetsDone() {
    if (!WO || WO.mode !== "strength") return false;
    return WO.setsDone.every(arr => arr.every(Boolean));
  }

  function finishWO() {
    if (!WO || WO.done) return;
    WO.done = true;
    const c = WO.course;
    let min, kcal;
    let moves;
    if (WO.mode === "strength") {
      moves = collectWorkoutMoves();
      const did = moves.reduce((count, move) => count + move.sets.length, 0);
      if (c.custom) {
        min = did ? Math.max(1, Math.round(WO.activeSeconds / 60)) : 0;
        kcal = 0;
      } else {
        const st = window.courseStats(c, App.S.profile.weight);
        const total = c.blocks.reduce((a, b) => a + b.sets, 0);
        const frac = did / (total || 1);
        min = did ? Math.max(1, st.min * frac) : 0; kcal = st.kcal * frac;
      }
    } else {
      const st = c.type === "single" ? { kcal: window.exKcal(woEx(c.singleEx), App.S.profile.weight, WO.elapsed / 60) } : window.courseStats(c, App.S.profile.weight);
      const frac = WO.total ? WO.elapsed / WO.total : 0;
      min = WO.elapsed / 60;
      kcal = c.type === "single" ? st.kcal : st.kcal * frac;
    }
    const draft = WO;
    delete App.S.workoutDraft;
    const best = moves?.length ? Growth.newBest(moves) : "";
    const saved = min >= 1 ? App.logWorkout(c.id || null, c.name, min, kcal, WO.tag, WO.wd, { moves }) : store.save();
    if (!saved) {
      draft.done = false;
      App.S.workoutDraft = draft;
      clearInterval(woTimer);
      App.showModal(`<h4>训练记录保存失败</h4><div class="mp">本次训练仍在，腾出存储空间后可以重试。</div>
        <button class="btn" data-action="woFinishEarly">重试保存</button>`);
      return;
    }
    App.closeModal();
    closeWO();
    const summary = "训练完成 🔥 已记录 " + Math.round(min) + " 分钟" + (c.custom ? "" : " / " + Math.round(kcal) + " kcal");
    App.toast(min >= 1 ? summary + best : "本次训练未产生记录", true);
  }

  function woExitConfirm() {
    if (!WO) return;
    const canFinish = WO.mode === "strength" ? WO.setsDone.some(sets => sets.some(Boolean)) : WO.elapsed >= 60;
    App.showModal(`<h4>退出训练？</h4><div class="mp">可以暂存，回到首页后继续。</div>
      <div class="mbtns wo-exit-actions">
        <button class="btn" data-action="woSuspend">暂存并退出</button>
        <button class="btn ghost" data-action="closeModal">继续训练</button>
        ${canFinish ? '<button class="btn ghost" data-action="woFinishEarly">结束并记录</button>' : ""}
        <button class="btn danger" data-action="woQuit">放弃</button>
      </div>`);
  }

  function renderWOMain() {
    const el = $("#wo"); if (!el || !WO) return;
    const V = window.Views;
    const step = woCur();
    if (WO.mode === "strength") { renderWOStrength(el); return; }
    const ex = step ? woEx(step.ex) : null;
    const isRest = step && step.phase === "rest";
    const pct = step ? 1 - WO.remain / (step.sec || 1) : 0;
    const C = 2 * Math.PI * 66;
    const next = WO.steps[WO.idx + 1];
    el.innerHTML = `
      <div class="wo-top"><span class="wo-title">${V.esc(WO.course.name)} · ${WO.idx + 1}/${WO.steps.length}</span>
        <button class="wo-exit" data-action="woExit">退出训练</button></div>
      <div class="wo-progress">${WO.steps.map((s, i) => `<i class="${i < WO.idx ? "on" : i === WO.idx ? "cur" : ""}"></i>`).join("")}</div>
      <div class="wo-body wo-timed">
        <section class="wo-active-card ${isRest ? "is-resting" : ""}">
        <div class="wo-phase" role="status">${WO.paused ? "计时已暂停" : isRest ? "组间休息" : "当前动作"}</div>
        <div class="wo-name">${isRest ? "休息" : (ex ? ex.name : step.label)}</div>
        <div class="wo-sets">${step.label}${!isRest && ex ? " · " + ex.target.join("·") : ""}</div>
        <div class="wo-timer-dial">
        <svg class="wo-ring" viewBox="0 0 150 150" aria-hidden="true">
          <circle cx="75" cy="75" r="66" fill="none" stroke="#232936" stroke-width="10"/>
          <circle id="wo-arc" cx="75" cy="75" r="66" fill="none" stroke="${isRest ? "#C6FF4D" : "#FF6B2C"}" stroke-width="10"
            stroke-linecap="round" stroke-dasharray="${C.toFixed(0)}" stroke-dashoffset="${(C * (1 - pct)).toFixed(0)}" transform="rotate(-90 75 75)"/>
        </svg>
        <div class="wo-timer ${isRest ? "rest" : "work"}" id="wo-timer">${fmt(WO.remain)}</div>
        </div>
        <div class="wo-next">${next ? "接下来 · " + (next.phase === "rest" ? "休息 " + next.sec + " 秒" : (woEx(next.ex) || {}).name || next.label) : "最后一项"}</div>
        </section>
        ${!isRest && ex && window.exGif && window.exGif(ex.id) ? `<div class="wo-demo"><div class="exa-card" style="width:170px;height:170px"><img src="${window.exGif(ex.id)}" alt="${ex.name} 演示" style="width:100%;height:100%;object-fit:contain;background:#fff"></div></div>`
          : !isRest && ex && window.exImg && window.exImg(ex.id) ? `<div class="wo-demo"><div class="exa-card" style="width:170px;height:150px"><img src="${window.exImg(ex.id)}" alt="${ex.name} 演示" style="width:100%;height:100%;object-fit:cover"></div></div>`
          : !isRest && ex && window.ExAnim ? `<div class="wo-demo">${window.ExAnim.demo(ex, { w: 170, h: 150 })}</div>` : ""}
        ${!isRest && ex ? `<div class="wo-tips"><b>${V.esc(ex.name)}</b>：${ex.tips[0]} · ${ex.tips[1] || ""}<br>🫁 ${ex.breath} · <button class="link" data-action="woVideo" data-id="${ex.id}" style="background:none;border:none;padding:0;cursor:pointer">📹 看真人示范</button></div>` : ""}
      </div>
        <div class="wo-footer wo-timer-actions">
          <button class="btn ghost" data-action="woPrev" ${WO.idx === 0 ? "disabled" : ""}>‹ 上一步</button>
          <button class="btn" data-action="woPause">${WO.paused ? "继续" : "暂停"}</button>
          <button class="btn ghost" data-action="woNext">跳过 ›</button>
      </div>`;
  }

  function renderWOStrength(el) {
    const V = window.Views;
    const course = WO.course;
    const target = currentStrengthSet();
    if (!target) { finishWO(); return; }
    const { b, s } = target;
    const block = course.blocks[b];
    const ex = woEx(block.ex);
    const name = V.esc(block.name || ex?.name || block.ex);
    const done = WO.setsDone.reduce((total, sets) => total + sets.filter(Boolean).length, 0);
    const total = course.blocks.reduce((count, move) => count + move.sets, 0);
    const rest = WO.rest;
    const bodyScroll = $("#wo .wo-body")?.scrollTop || 0;
    const lift = WO.lifts[b];
    const last = App.lastStrengthMove(workoutMoveKey(block));
    const lastSet = last?.sets.slice().reverse().find(set => set.weight != null || set.reps != null);

    el.innerHTML = `
      <div class="wo-top"><span class="wo-title">${V.esc(course.name)}</span>
        <button class="wo-exit" data-action="woExit">退出训练</button></div>
      <div class="wo-body wo-strength">
        <div class="wo-summary"><span>本次进度</span><b>${done} / ${total} 组</b></div>
        <progress class="wo-meter" value="${done}" max="${total}" aria-label="训练进度"></progress>
        <section class="wo-active-card ${rest ? "is-resting" : ""}" aria-label="${rest ? "休息及下一组" : "当前训练动作"}">
          <div class="wo-card-top">
            <div>
              <span class="wo-stage" role="status">${rest ? (WO.paused ? "休息计时已暂停" : "组间休息") : "当前动作"}</span>
              <h2>${name}</h2>
            </div>
            <span class="wo-move-index" aria-label="第 ${b + 1} 个动作，共 ${course.blocks.length} 个">${b + 1} / ${course.blocks.length}</span>
          </div>
          <div class="wo-current-meta">
            <strong>${rest ? "下一组 · " : ""}第 ${s + 1} / ${block.sets} 组</strong>
            <span>${V.esc(block.reps)}${typeof block.reps === "number" ? " 次" : ""}</span>
            ${workoutSwapOptions(b).length ? `<button class="wo-text-button" data-action="woSwapOpen" data-b="${b}">替换动作</button>` : ""}
          </div>
          ${rest ? `<div id="wo-restbar" class="wo-rest-clock">
            <span class="wo-rest-number" id="rest-num" aria-label="剩余休息时间">${fmt(rest.remain)}</span>
            <progress id="rest-meter" class="wo-meter" value="${rest.remain}" max="${rest.sec}" aria-hidden="true"></progress>
          </div>` : (ex ? `<div class="wo-current-help"><span>${V.esc(ex.tips[0])}</span><button class="wo-text-button" data-action="woVideo" data-id="${ex.id}">动作示范</button></div>` : "")}
          ${lastSet ? `<div class="wo-last-set"><span>上次 ${V.esc(last.date.slice(5))} · ${V.strengthSetText(lastSet)}</span>
            <button class="wo-text-button" data-action="woUseLast" data-b="${b}">填入上次</button></div>` : ""}
          ${!rest ? `<div class="wo-lift-fields">
            <label>重量（kg）<input type="number" min="0" step="any" inputmode="decimal" data-wo-lift="weight" data-b="${b}" value="${V.esc(lift.weight)}" placeholder="选填"></label>
            <label>实际次数<input type="number" min="1" step="1" inputmode="numeric" data-wo-lift="reps" data-b="${b}" value="${V.esc(lift.reps)}" placeholder="选填"></label>
          </div>` : ""}
        </section>

        <section class="wo-queue">
          <h3>动作清单</h3>
          ${course.blocks.map((move, bi) => {
            const entry = woEx(move.ex);
            const moveName = V.esc(move.name || entry?.name || move.ex);
            const marks = WO.setsDone[bi];
            const count = marks.filter(Boolean).length;
            return `<section class="wo-queue-item ${bi === b ? "is-current" : ""}">
              <div class="wo-queue-heading">
                <div class="wo-queue-icon" aria-hidden="true">${entry ? V.exIcon(entry) : "🏋️"}</div>
                <div class="wo-queue-name"><b>${moveName}</b><span>${count}/${marks.length} 组 · ${V.esc(move.reps)}${typeof move.reps === "number" ? "次" : ""}</span></div>
                ${count === marks.length ? `<span class="wo-complete-label">已完成</span>`
                  : bi !== b ? `<button class="wo-text-button" data-action="woFocus" data-b="${bi}" aria-label="切换到${moveName}">切换</button>` : ""}
              </div>
              ${bi !== b && workoutSwapOptions(bi).length ? `<button class="wo-text-button" data-action="woSwapOpen" data-b="${bi}" aria-label="替换${moveName}">替换动作</button>` : ""}
              <div class="wo-set-grid" aria-label="${moveName}的组数记录">
                ${marks.map((marked, si) => `<button class="wo-set-chip ${marked ? "is-done" : bi === b && si === s ? "is-next" : ""}"
                  title="${WO.setDetails[bi][si] ? V.strengthSetText(WO.setDetails[bi][si]) : ""}" data-action="woSet" data-b="${bi}" data-s="${si}" aria-label="${moveName}第 ${si + 1} 组" aria-pressed="${marked}">${marked ? "✓" : si + 1}</button>`).join("")}
              </div>
            </section>`;
          }).join("")}
        </section>
        ${course.warmup?.length ? `<div class="wo-tips">热身 · ${course.warmup.map(m => woEx(m.ex)?.name).filter(Boolean).join("、")}</div>` : ""}
        ${course.cooldown?.length ? `<div class="wo-tips">放松 · ${course.cooldown.map(m => woEx(m.ex)?.name).filter(Boolean).join("、")}</div>` : ""}
      </div>
      <div class="wo-footer">
        ${rest ? `<div class="wo-rest-controls"><button class="wo-text-button" data-action="woPause">${WO.paused ? "继续计时" : "暂停计时"}</button>
          <button class="wo-text-button" data-action="woSkipRest">跳过休息</button></div>` : ""}
        <button class="btn wo-primary" ${rest ? "disabled" : `data-action="woCompleteSet" data-b="${b}" data-s="${s}"`}>
          ${rest ? "休息结束后开始下一组" : "完成这组"}</button>
      </div>`;
    const body = $("#wo .wo-body");
    if (body) body.scrollTop = bodyScroll;
  }

  function updateRestUI() {
    const number = $("#rest-num");
    if (number) number.textContent = fmt(WO.rest.remain);
    const meter = $("#rest-meter");
    if (meter) meter.value = WO.rest.remain;
  }

  function updateTimerUI() {
    const t = $("#wo-timer");
    if (t && woCur()) t.textContent = fmt(WO.remain);
    const arc = $("#wo-arc");
    if (arc && woCur()) {
      const pct = 1 - WO.remain / (woCur().sec || 1);
      const C = 2 * Math.PI * 66;
      arc.setAttribute("stroke-dashoffset", (C * (1 - pct)).toFixed(0));
    }
  }

  function fmt(s) {
    s = Math.max(0, s);
    return Math.floor(s / 60) + ":" + (s % 60 < 10 ? "0" : "") + (s % 60);
  }

  /* ============================================================
     PhotoDB：IndexedDB 照片库（身材记录，自由拍·可多张）
     ============================================================ */
  window.PhotoDB = (function () {
    let dbp = null;
    function open() {
      if (dbp) return dbp;
      dbp = new Promise((res, rej) => {
        const rq = indexedDB.open("fitday-photos-pro", 1);
        rq.onupgradeneeded = e => { e.target.result.createObjectStore("photos", { keyPath: "id" }); };
        rq.onsuccess = e => res(e.target.result);
        rq.onerror = e => rej(e.target.error);
      });
      return dbp;
    }
    async function put(rec) {
      const db = await open();
      return new Promise((res, rej) => {
        const tx = db.transaction("photos", "readwrite");
        tx.objectStore("photos").put(rec);
        tx.oncomplete = res; tx.onerror = () => rej(tx.error);
      });
    }
    async function get(id) {
      const db = await open();
      return new Promise((res, rej) => {
        const rq = db.transaction("photos").objectStore("photos").get(id);
        rq.onsuccess = () => res(rq.result || null); rq.onerror = () => rej(rq.error);
      });
    }
    async function all() {
      const db = await open();
      return new Promise((res, rej) => {
        const rq = db.transaction("photos").objectStore("photos").getAll();
        rq.onsuccess = () => res(rq.result || []); rq.onerror = () => rej(rq.error);
      });
    }
    async function del(id) {
      const db = await open();
      return new Promise((res, rej) => {
        const tx = db.transaction("photos", "readwrite");
        tx.objectStore("photos").delete(id);
        tx.oncomplete = res; tx.onerror = () => rej(tx.error);
      });
    }
    return { put: put, get: get, all: all, del: del };
  })();

  /* 压缩图片：长边 1024，jpeg 0.82 */
  function compressImage(dataURL) {
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => {
        const long = Math.max(img.width, img.height);
        const scale = Math.min(1, 1024 / long);
        const cv = document.createElement("canvas");
        cv.width = Math.round(img.width * scale); cv.height = Math.round(img.height * scale);
        cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
        res(cv.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = () => rej(new Error("图片读取失败"));
      img.src = dataURL;
    });
  }

  function refreshPhotoCache() {
    return PhotoDB.all().then(list => {
      list.sort((a, b) => (a.date + a.takenAt < b.date + b.takenAt ? 1 : -1));
      App.photoCache = list;
      return list;
    }).catch(() => []);
  }

  /* ============================================================
     FitUI：搜索过滤与文件导入
     ============================================================ */
  window.FitUI = {
    foodSheet: null,
    foodDraft: null,
    foodFilter: { query: "", cat: "all", limit: 8, meal: null },
    exerciseFilter: { query: "", cat: "all", equip: "all", limit: 24 },
    exSearch(value) { this.updateExercises({ query: value, limit: 24 }); },
    updateExercises(changes) {
      Object.assign(this.exerciseFilter, changes);
      const list = $("#ex-list");
      if (list) list.innerHTML = window.Views.exListHTML(this.exerciseFilter);
    },
    foodSearch(query) { this.updateFoods({ query, limit: 8 }); },
    updateFoods(changes) {
      Object.assign(this.foodFilter, changes);
      const list = $("#food-results");
      if (list) list.innerHTML = window.Views.foodResultsHTML(this.foodFilter);
    },
    refreshFoodDraft() {
      const draft = $("#food-draft");
      if (draft) draft.innerHTML = window.Views.foodDraftHTML(this.foodDraft);
      const target = $("#food-target");
      if (target) target.innerHTML = window.Views.foodTargetHTML(this.foodDraft ? null : this.foodFilter.meal);
      this.updateFoods({});
    },
    /* 自由拍照：想拍就拍，一天可多张（可选补记日期） */
    photoFile(input) {
      const f = input.files && input.files[0];
      input.value = "";
      if (!f) return;
      if (!/^image\//.test(f.type)) return App.toast("请选择图片文件");
      const date = ($("#ph-date") || {}).value || App.todayKey();
      const rd = new FileReader();
      rd.onload = () => {
        compressImage(rd.result).then(dataURL => {
          return PhotoDB.put({ id: "p" + Date.now() + Math.floor(Math.random() * 999), date: date, data: dataURL, takenAt: new Date().toISOString() });
        }).then(() => {
          const log = App.S.logs[date] || (App.S.logs[date] = {});
          log.photos = (log.photos || 0) + 1;
          store.save();
          return refreshPhotoCache();
        }).then(() => {
          App.closeSheet(); App.render();
          App.notify("📸 已记录！坚持拍，变化看得见", true);
        }).catch(e => App.toast("保存失败：" + e.message));
      };
      rd.readAsDataURL(f);
    },
    /* 头像上传：读图 → 居中裁方 → 压缩 480px JPEG → 存本机 */
    avatarFile(input) {
      const f = input.files && input.files[0];
      input.value = "";
      if (!f) return;
      if (!/^image\//.test(f.type)) return App.toast("请选择图片文件（JPG/PNG）");
      const rd = new FileReader();
      rd.onload = () => {
        const img = new Image();
        img.onload = () => {
          try {
            const S = 480;
            const side = Math.min(img.width, img.height);
            const cv = document.createElement("canvas");
            cv.width = S; cv.height = S;
            const x = cv.getContext("2d");
            x.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, S, S);
            const url = cv.toDataURL("image/jpeg", 0.82);
            if (url.length > 300000) return App.toast("图片太大，换一张小点的试试");
            App.S.profile.avatar = url;
            store.save();
            App.showSheet(window.Views.sheetAvatar());
            App.render();
            App.toast("头像已更新 ✓", true);
          } catch (e) { App.toast("处理失败：" + e.message); }
        };
        img.onerror = () => App.toast("图片读取失败");
        img.src = rd.result;
      };
      rd.readAsDataURL(f);
    },
    importFile(input) {
      const f = input.files && input.files[0];
      if (!f) return;
      const rd = new FileReader();
      rd.onload = () => {
        try {
          const data = JSON.parse(rd.result);
          if (!data.profile || !data.plan) throw new Error("文件格式不对");
          const photos = data.photos || [];
          delete data.photos;
          if (!data.trainingOverrides) data.trainingOverrides = {};
          App.S = data;
          store.save();
          App.closeSheet();
          App.applyTheme(App.S.settings.theme);
          App.applyFont(App.S.settings.fontSize);
          const restore = photos.length
            ? Promise.all(photos.map(p => PhotoDB.put({ id: "p" + (p.takenAt || p.date).replace(/[^0-9]/g, "") + Math.floor(Math.random() * 999), date: p.date, data: p.data, takenAt: p.takenAt || p.date + "T12:00:00.000Z" }))).then(() => refreshPhotoCache())
            : refreshPhotoCache();
          restore.then(list => {
            App.render();
            App.toast(list.length ? "导入成功，含 " + list.length + " 张照片 ✓" : "导入成功，数据已恢复 ✓", true);
          });
        } catch (e) { App.toast("导入失败：" + e.message); }
      };
      rd.readAsText(f);
    }
  };

  /* ============================================================
     动作分发
     ============================================================ */
  function captureOnboardingProfile() {
    if (App.S.ui.obStep !== 1) return;
    for (const field of ["name", "age", "height", "weight"]) {
      App.S.ui.obData[field] = $("#ob-" + field).value.trim();
    }
  }

  function dispatch(action, el) {
    const A = App, V = window.Views, E = window.FitEngine;
    const [act, arg] = action.split("|");

    if (act.startsWith("fd")) return Growth.handle(act,arg,store.save,dispatch);
    switch (act) {
      /* 引导 */
      case "obNext":
        if (A.S.ui.obStep === 1) {
          captureOnboardingProfile();
          const { name, age, height, weight } = A.S.ui.obData;
          if (!name) return A.toast("先告诉我你的昵称吧");
          if (!age || age < 10 || age > 90 || !height || height < 100 || height > 250 || !weight || weight < 25 || weight > 300)
            return A.toast("请填写正确的年龄/身高/体重");
        }
        A.S.ui.obStep = Math.min(3, A.S.ui.obStep + 1);
        store.save(); A.render(); break;
      case "obPrev": captureOnboardingProfile(); A.S.ui.obStep = Math.max(0, A.S.ui.obStep - 1); store.save(); A.render(); break;
      case "obSet": captureOnboardingProfile(); A.S.ui.obData[el.dataset.k] = el.dataset.v; store.save(); A.render(); break;
      case "obToggleDay": {
        const d = A.S.ui.obData;
        let arr = String(d.days || "1,3,5").split(",").map(s => parseInt(s, 10)).filter(n => n >= 0 && n <= 6);
        const day = +el.dataset.v;
        if (arr.includes(day)) {
          if (arr.length <= 2) return A.toast("至少留2天，AI才能安排分化哦");
          arr = arr.filter(x => x !== day);
        } else {
          if (arr.length >= 6) return A.toast("留一天休息吧——肌肉是在休息时生长的🌱");
          arr.push(day);
        }
        d.days = arr.sort((a, b) => a - b).join(",");
        store.save(); A.render(); break;
      }
      case "obDayTime": {
        const d = A.S.ui.obData;
        if (!d.dayTimes) d.dayTimes = {};
        d.dayTimes[+el.dataset.wd] = el.dataset.v;
        store.save(); A.render(); break;
      }
      case "obGen": {
        const d = A.S.ui.obData;
        const daysArr = String(d.days || "1,3,5").split(",").map(s => parseInt(s, 10)).filter(n => n >= 0 && n <= 6);
        if (!d.sex || !d.goal || !d.level || !d.activity || !d.timePref || !d.equip) return A.toast("还有选项没选完哦");
        if (daysArr.length < 2) return A.toast("至少选2天有时间，AI才能安排分化哦");
        A.S.ui.obStep = 3.5; A.render();
        const dayNames = daysArr.slice().sort((a, b) => a - b).map(x => "周" + "一二三四五六日"[x]).join("、");
        const seq = ["计算基础代谢 BMR →", "估算每日消耗 TDEE →", "确定热量与三大营养素 →", "在" + dayNames + "安排分化训练 →", "分配动作/组数/起始重量 →", "分配饮水与提醒 →"];
        let i = 0;
        const t = setInterval(() => {
          const gt = $("#gen-text");
          if (gt && seq[i]) gt.textContent = seq[i];
          i++;
          if (i > seq.length) {
            clearInterval(t);
            /* 收集按天时间：时段 chips + 精确钟点 */
            const dayTimes = Object.assign({}, d.dayTimes || {});
            const dayTimesExact = Object.assign({}, d.dayTimesExact || {});
            document.querySelectorAll("input[data-role=obExact]").forEach(inp => {
              if (inp.value) dayTimesExact[inp.dataset.wd] = inp.value;
            });
            const profile = {
              name: d.name, sex: d.sex, age: +d.age, height: +d.height, weight: +d.weight,
              level: d.level, goal: d.goal, days: d.days, daysPerWeek: daysArr.length,
              timePref: d.timePref, equip: d.equip,
              activity: d.activity, trainPref: d.timePref,
              dayTimes: dayTimes, dayTimesExact: dayTimesExact
            };
            try {
              const plan = E.buildPlan(profile);
              window._obPlan = plan;
              A.S.profile = profile;
              A.S.plan = plan;
              A.S.ui.obStep = 4;
              store.save(); A.render();
            } catch (error) {
              console.error("FitDay plan generation failed", error);
              A.S.ui.obStep = 3;
              store.save(); A.render();
              A.toast("计划生成失败，填写的信息已保留，请点击生成按钮重试。", true);
            }
          }
        }, 700);
        break;
      }
      case "obFinish": {
        if (window._obPlan) A.S.plan = window._obPlan;
        if (!A.S.plan && A.S.profile) A.S.plan = E.buildPlan(A.S.profile);
        A.S.ui.obStep = 0;
        A.S.obDone = true;
        store.save();
        if (!A.S.coachMsgs || !A.S.coachMsgs.length) A.seedCoach();
        A.navigate("home", null, false);
        A.toast("欢迎来到 FitDay！今天就开始第一次训练吧 🔥", true);
        A.askNotifPermission();
        break;
      }

      /* 导航 */
      case "nav": A.navigate(arg || el.dataset.nav); break;
      case "back": A.back(); break;

      /* 训练 */
      case "course": A.closeSheet(); A.navigate("course", el.dataset.id); break;
      case "ex": A.closeSheet(); A.navigate("exercise", el.dataset.id); break;
      case "planDay": A.showSheet(V.sheetPlanDay(+(arg ?? el.dataset.wd), !A.S.obDone)); break;
      case "startPlanDay": A.closeSheet(); A.startPlanDay(+(arg ?? el.dataset.wd ?? A.weekdayIdx())); break;
      case "customPlanOpen": A.showSheet(V.sheetCustomPlan(+(arg ?? el.dataset.wd))); break;
      case "customExerciseAdd": {
        const list = $("#custom-exercises");
        if (list.children.length >= 12) return A.toast("每天最多添加12个动作");
        list.insertAdjacentHTML("beforeend", V.customExerciseRow());
        list.lastElementChild.querySelector("[data-field=name]").focus();
        break;
      }
      case "customExerciseRemove": {
        const list = $("#custom-exercises");
        if (list.children.length === 1) return A.toast("至少保留一个动作");
        el.closest(".custom-exercise").remove();
        break;
      }
      case "customPlanSave": {
        const wd = +el.dataset.wd;
        const title = $("#custom-title").value.trim();
        if (!title || title.length > 36) return A.toast("请填写训练名称（最多36字）", true);
        const exercises = Array.from($("#custom-exercises").children, row => {
          const value = field => row.querySelector(`[data-field=${field}]`).value.trim();
          const name = value("name");
          const restInput = value("rest");
          const match = window.EXERCISES.find(e => e.name === name);
          return { name, ex: match?.id, sets: +value("sets"), reps: +value("reps"), rest: restInput === "" ? NaN : +restInput };
        });
        if (!exercises.length || exercises.some(({ name, sets, reps, rest }) => !name || name.length > 36 ||
          !Number.isInteger(sets) || sets < 1 || sets > 10 || !Number.isInteger(reps) || reps < 1 || reps > 100 ||
          !Number.isInteger(rest) || rest < 0 || rest > 600)) {
          return A.toast("动作需要名称、1–10组、每组1–100次和0–600秒休息", true);
        }
        const base = A.S.plan.week[wd];
        A.S.trainingOverrides[wd] = { wd, type: "strength", focus: "full", title, exercises, custom: true,
          time: base.time, note: "按你设置的动作和组数训练" };
        if (wd===A.weekdayIdx()) delete A.todayLog().choice;
        store.save(); A.closeSheet(); A.render(); A.toast("自定义训练已保存 ✓");
        break;
      }
      case "customPlanRest": {
        const wd = +el.dataset.wd;
        A.S.trainingOverrides[wd] = { wd, type: "rest", focus: "rest", title: "休息", custom: true,
          time: null, note: "固定休息日" };
        if (wd===A.weekdayIdx()) delete A.todayLog().choice;
        store.save(); A.closeSheet(); A.render(); A.toast("已设为每周固定休息日 ✓");
        break;
      }
      case "customPlanReset":
        delete A.S.trainingOverrides[el.dataset.wd];
        if (+el.dataset.wd===A.weekdayIdx()) delete A.todayLog().choice;
        store.save(); A.closeSheet(); A.render(); A.toast("已恢复系统安排 ✓");
        break;
      case "workoutQuickOpen": {
        const date = A.todayKey();
        const day = Growth.current();
        const recent = A.recentWorkouts(3);
        const previous = A.previousWorkout();
        const repeat = previous?.workout;
        const today = A.todayLog().workouts || [];
        const canRepeat = repeat && Number.isInteger(repeat.min) && repeat.min > 0 && repeat.min <= 1440 &&
          !today.some(workout => workout.name === repeat.name && workout.min === repeat.min);
        const planned = ["strength", "cardio"].includes(day.type) ? [day.title] : [];
        const defaults = ["椭圆机", "跑步机坡走", "臀腿训练", "上肢训练", "步行"];
        const names = [...new Set([...planned, ...recent.map(item => item.workout.name), ...defaults])];
        A.quickWorkout = {
          date, selected: null, repeat: canRepeat ? previous : null,
          options: names.map(name => ({ name, minutes: recent.find(item => item.workout.name === name)?.workout.min }))
        };
        A.showSheet(V.sheetQuickWorkout(A.quickWorkout));
        break;
      }
      case "workoutQuickSelect": {
        const index = Number(el.dataset.option);
        if (!A.quickWorkout?.options[index]) break;
        A.quickWorkout.selected = index;
        A.showSheet(V.sheetQuickWorkout(A.quickWorkout));
        break;
      }
      case "workoutQuickBack":
        if (!A.quickWorkout) break;
        A.quickWorkout.selected = null;
        A.showSheet(V.sheetQuickWorkout(A.quickWorkout));
        break;
      case "workoutQuickRepeat":
      case "workoutQuickSave": {
        const quick = A.quickWorkout;
        if (!quick) break;
        const repeat = act === "workoutQuickRepeat";
        const name = repeat ? quick.repeat?.workout.name : quick.options[quick.selected]?.name;
        const minutes = Number(repeat ? quick.repeat?.workout.min
          : el.dataset.min === "custom" ? $("#quick-workout-minutes").value : el.dataset.min);
        const date = A.todayKey();
        if (!name?.trim()) break;
        if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) return A.toast("请输入 1–1440 分钟");
        if (quick.date !== date) {
          A.closeSheet();
          A.render();
          return A.toast("日期变了，请重新打开「记运动」");
        }
        if (!A.logWorkout(null, name, minutes, 0, "自记", A.weekdayIdx(), { date, manual: true }))
          return A.toast("运动记录保存失败，请重试");
        A.closeSheet();
        A.render();
        A.toast("已记录 " + name + " · " + minutes + " 分钟");
        break;
      }
      case "workoutLogOpen":
        A.quickWorkout = null;
        A.showSheet(V.sheetManualWorkout());
        break;
      case "workoutLogSave": {
        const name = $("#manual-name").value.trim();
        const min = +$("#manual-min").value;
        const date = $("#manual-date").value;
        const parsed = new Date(date + "T00:00:00");
        if (!name || name.length > 36) return A.toast("请填写运动名称（最多36字）", true);
        if (!Number.isInteger(min) || min < 1 || min > 1440) return A.toast("请输入1–1440分钟", true);
        if (!Number.isFinite(parsed.getTime()) || A.dayKey(parsed) !== date || date > A.todayKey())
          return A.toast("请选择今天或过去的日期", true);
        const note = $("#manual-note").value.trim().slice(0, 120);
        if (!A.logWorkout(null, name, min, 0, "自记", (parsed.getDay() + 6) % 7, { date, note, manual: true }))
          return A.toast("运动记录保存失败，请重试");
        A.closeSheet(); A.render(); A.toast("已记录 " + name + " · " + min + "分钟 ✓", true);
        break;
      }
      case "fitnessSection":
        A.S.ui.fitSection = arg === "library" ? "library" : "courses";
        store.save(); A.render();
        break;
      case "exerciseMore":
        FitUI.updateExercises({ limit: FitUI.exerciseFilter.limit + 24 });
        break;
      case "courseCat": {
        A.S.ui.courseCat = el.dataset.v;
        document.querySelectorAll("#course-chips .chip").forEach(c => c.classList.toggle("on", c.dataset.v === el.dataset.v));
        $("#course-list").innerHTML = V.courseListHTML(el.dataset.v);
        break;
      }
      case "startCourse":
        startCourseById(arg || el.dataset.id); break;
      case "startSingle":
        startSingleEx(el.dataset.id); break;
      case "woExit": woExitConfirm(); break;
      case "woSuspend": suspendWorkout(); break;
      case "woResume": resumeWorkout(); break;
      case "woQuit": {
        const draft = A.S.workoutDraft;
        delete A.S.workoutDraft;
        if (!checkpointWorkout()) { A.S.workoutDraft = draft; break; }
        A.closeModal();
        closeWO();
        break;
      }
      case "woUseLast": {
        if (WO?.mode !== "strength" || WO.rest) break;
        const index = Number(el.dataset.b);
        const block = WO.course.blocks[index];
        if (!block) break;
        const last = A.lastStrengthMove(workoutMoveKey(block));
        const set = last?.sets.slice().reverse().find(entry => entry.weight != null || entry.reps != null);
        if (!set) break;
        WO.lifts[index] = { weight: String(set.weight ?? ""), reps: String(set.reps ?? "") };
        checkpointWorkout();
        renderWOMain();
        break;
      }
      case "woSwapOpen": openWorkoutSwap(Number(el.dataset.b)); break;
      case "woSwapFilter": openWorkoutSwap(Number(el.dataset.b), el.dataset.equip); break;
      case "woSwapApply": swapWorkoutMove(Number(el.dataset.b), el.dataset.id); break;
      case "woFinishEarly": finishWO(); break;
      case "woPause":
        if (WO && (WO.mode !== "strength" || WO.rest)) setWorkoutPaused(!WO.paused);
        break;
      case "woNext": advanceStep(); break;
      case "woPrev":
        if (WO && WO.idx > 0) { WO.idx--; WO.remain = WO.steps[WO.idx].sec; checkpointWorkout(); renderWOMain(); } break;
      case "woCompleteSet":
      case "woSet":
        markStrengthSet(+el.dataset.b, +el.dataset.s, act === "woCompleteSet");
        break;
      case "woFocus": {
        const block = +el.dataset.b;
        if (WO?.mode === "strength" && WO.setsDone[block]?.includes(false)) {
          WO.strengthBlock = block;
          checkpointWorkout();
          $("#wo .wo-body").scrollTop = 0;
          renderWOMain();
        }
        break;
      }
      case "woSkipRest": if (WO?.rest) endStrengthRest(false); break;
      case "woVideo": exVideoModal(el.dataset.id); break;
      case "goOnTrain": {
        A.closeModal();
        if (typeof A._goOn === "function") { const f = A._goOn; A._goOn = null; f(); }
        break;
      }

      /* 主题与生理期 */
      case "openTheme": A.showSheet(V.sheetTheme()); break;
      case "setTheme": {
        A.S.settings.theme = el.dataset.v;
        A.applyTheme(el.dataset.v);
        store.save();
        A.showSheet(V.sheetTheme());
        A.toast("已切换主题 🎨 " + el.dataset.v);
        break;
      }
      case "openFont": A.showSheet(V.sheetFont()); break;
      case "setFont": {
        A.S.settings.fontSize = el.dataset.v;
        A.applyFont(el.dataset.v);
        store.save();
        A.showSheet(V.sheetFont());
        A.render();
        break;
      }
      case "openCycle": A.showSheet(V.sheetCycle()); break;
      case "cycleSave": {
        if (!A.S.cycles) A.S.cycles = { enabled: true, starts: [], periodLen: 5, cycleLen: 28 };
        const cy = A.S.cycles;
        const last = ($("#cy-last") || {}).value;
        const plen = +($("#cy-plen") || {}).value;
        const clen = +($("#cy-clen") || {}).value;
        if (last) {
          cy.starts = (cy.starts || []).filter(s => s !== last);
          cy.starts.push(last);
        } else if (!(cy.starts || []).length) { A.toast("请先选择最近一次月经开始日期"); break; }
        if (plen >= 2 && plen <= 10) cy.periodLen = plen;
        if (clen >= 21 && clen <= 45) cy.cycleLen = clen;
        store.save();
        A.closeSheet(); A.render();
        A.toast("生理期管理已保存 🌸 训练会自动适配", true);
        break;
      }
      case "cycleDel": {
        if (!A.S.cycles) break;
        A.S.cycles.starts = (A.S.cycles.starts || []).filter(s => s !== el.dataset.v);
        store.save(); A.showSheet(V.sheetCycle());
        break;
      }

      /* 饮食 */
      case "foodCat": {
        const cat = el.dataset.v;
        FitUI.updateFoods({ cat, limit: 8 });
        document.querySelectorAll("#food-chips .chip").forEach(chip => {
          const selected = chip.dataset.v === cat;
          chip.classList.toggle("on", selected);
          chip.setAttribute("aria-pressed", selected);
        });
        break;
      }
      case "moreFoods":
        FitUI.updateFoods({ limit: FitUI.foodFilter.limit + 8 });
        break;
      case "foodBatchStart":
        FitUI.foodDraft = { meal: FitUI.foodFilter.meal || A.guessMeal(), items: new Map() };
        FitUI.refreshFoodDraft();
        break;
      case "foodBatchCancel":
        FitUI.foodDraft = null;
        FitUI.refreshFoodDraft();
        A.closeSheet();
        break;
      case "foodBatchContinue":
        A.closeSheet();
        $("#food-library")?.scrollIntoView({ behavior: "smooth", block: "start" });
        break;
      case "foodReuseMeal": {
        if (FitUI.foodDraft?.items.size) {
          A.toast("请先保存或退出正在编辑的这餐");
          $("#food-library")?.scrollIntoView({ behavior: "smooth", block: "start" });
          break;
        }
        const meal = el.dataset.meal;
        const previous = el.dataset.combo != null ? A.S.combos[el.dataset.combo] : A.previousMeals().get(meal);
        if (!previous) return A.toast("还没有可复用的" + meal);
        const items = new Map(previous.items.map((entry, index) => [
          "copy:" + index, { food: dietEntryFood(entry), grams: foodGrams(entry.g) }
        ]));
        FitUI.foodDraft = { meal, items, sourceDate: previous.date, combo: el.dataset.combo!=null, sourceMeal: meal };
        FitUI.refreshFoodDraft();
        openFoodBatch();
        break;
      }
      case "foodPick": {
        const food = window.findFood(el.dataset.id);
        if (!food) break;
        const draft = FitUI.foodDraft;
        if (!draft) {
          openFoodSheet(food);
          break;
        }
        if (!draft.items.delete(food.id)) draft.items.set(food.id, { food, grams: food.portion?.g ?? 100 });
        FitUI.refreshFoodDraft();
        break;
      }
      case "foodBatchReview":
        if (FitUI.foodDraft?.items.size) openFoodBatch();
        break;
      case "foodBatchRemove":
        if (!FitUI.foodDraft?.items.delete(el.dataset.id)) break;
        FitUI.refreshFoodDraft();
        if (FitUI.foodDraft.items.size) openFoodBatch();
        else A.closeSheet();
        break;
      case "foodBatchSave": {
        const draft = FitUI.foodDraft;
        if (!draft?.items.size) break;
        const items = [...draft.items.values()];
        if (items.some(item => !foodGrams(item.grams))) return A.toast("请填写每样食物的份量");
        const entries = items.map(({ food, grams }) => makeDietEntry(food, foodGrams(grams), draft.meal));
        const log = A.todayLog();
        if (!saveDiet(log, [...(log.diet || []), ...entries])) break;
        FitUI.foodDraft = null;
        finishDietChange("已记入" + draft.meal + " · " + entries.length + " 样食物");
        break;
      }
      case "dietEdit": {
        const log = A.S.logs[el.dataset.date];
        const idx = Number(el.dataset.idx);
        const entry = log?.diet?.[idx];
        if (!entry) break;
        openFoodSheet(dietEntryFood(entry), { log, idx, entry });
        break;
      }
      case "setGrams": {
        const inp = $("#sheet-grams"); if (inp) inp.value = el.dataset.g;
        updateSheetKcal();
        break;
      }
      case "pickMeal": {
        const selection = FitUI.foodSheet || FitUI.foodDraft;
        if (!selection) break;
        selection.meal = el.dataset.v;
        document.querySelectorAll("#meal-chips .chip").forEach(chip => {
          const selected = chip.dataset.v === selection.meal;
          chip.classList.toggle("on", selected);
          chip.setAttribute("aria-pressed", selected);
        });
        if (selection === FitUI.foodDraft) $("#food-draft").innerHTML = V.foodDraftHTML(selection);
        break;
      }
      case "dietAddConfirm": {
        const selection = FitUI.foodSheet;
        if (!selection) break;
        const { food, meal, edit } = selection;
        const g = foodGrams($("#sheet-grams")?.value);
        if (!g) return A.toast("请输入正确的克数");
        const log = edit?.log || A.todayLog();
        const next = [...(log.diet || [])];
        const record = makeDietEntry(food, g, meal);
        if (edit) {
          if (next[edit.idx] !== edit.entry) return A.toast("这条记录已变动，请重新打开");
          next[edit.idx] = { ...edit.entry, ...record, t: edit.entry.t };
        } else {
          next.push(record);
        }
        if (!saveDiet(log, next)) break;
        finishDietChange(edit ? "已保存 · " + meal + " · " + food.name : "已记入" + meal + " · " + food.name + " " + g + "g ✓");
        break;
      }
      case "dietDel": {
        const log = A.S.logs[el.dataset.date];
        const idx = Number(el.dataset.idx);
        if (!log?.diet?.[idx]) break;
        const next = log.diet.filter((_, index) => index !== idx);
        if (saveDiet(log, next)) finishDietChange("已删除这条食物记录");
        break;
      }
      case "focusSearch": {
        FitUI.foodFilter.meal = el.dataset.meal;
        $("#food-target").innerHTML = V.foodTargetHTML(FitUI.foodDraft ? null : FitUI.foodFilter.meal);
        if (FitUI.foodDraft) {
          FitUI.foodDraft.meal = el.dataset.meal;
          $("#food-draft").innerHTML = V.foodDraftHTML(FitUI.foodDraft);
        }
        const search = $("#food-search");
        if (search) {
          search.focus();
          search.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        break;
      }
      case "clearFoodMeal":
        FitUI.foodFilter.meal = null;
        $("#food-target").innerHTML = "";
        break;
      case "customFoodOpen":
        A.showSheet(V.sheetCustomFood());
        break;
      case "customFoodSave": {
        const name = $("#cf-name").value.trim();
        const kcalInput = $("#cf-kcal");
        const kcal = Number(kcalInput.value);
        const [p, f, c] = ["#cf-p", "#cf-f", "#cf-c"].map(id => Number($(id).value));
        if (!name || !kcalInput.value) return A.toast("请填写名称和每100克热量");
        if (![kcal, p, f, c].every(n => Number.isFinite(n) && n >= 0)) return A.toast("营养数值须为非负数");
        const food = {
          id: "cf_" + Date.now(), name, cat: "custom", kcal, p, f, c,
          portion: { name: "1份", g: 100 }
        };
        const custom = window.allFoods().filter(item => item.cat === "custom");
        try {
          localStorage.setItem("fitday_custom_foods", JSON.stringify([...custom, food]));
        } catch (e) {
          return A.toast("自定义食物保存失败，请重试");
        }
        FitUI.updateFoods({});
        const count = $("#food-count");
        if (count) count.textContent = window.allFoods().length + " 种";
        if (FitUI.foodDraft) {
          FitUI.foodDraft.items.set(food.id, { food, grams: food.portion.g });
          FitUI.refreshFoodDraft();
          A.closeSheet();
        } else {
          openFoodSheet(food);
        }
        break;
      }

      /* 饮水 */
      case "waterAdd": {
        const log = A.todayLog();
        if (!log.water) log.water = [];
        log.water.push({ ml: +el.dataset.ml, t: new Date().toTimeString().slice(0, 5) });
        store.save(); A.render(); App.beep(1);
        const total = log.water.reduce((a, b) => a + b.ml, 0);
        if (total >= A.S.plan.water) A.toast("今日饮水目标达成 ✓", true);
        break;
      }
      case "waterUndo": {
        const log = A.todayLog();
        if (log.water && log.water.length) { log.water.pop(); store.save(); A.render(); }
        break;
      }

      /* 日历/报告 */
      case "calPrev": A.S.ui.calM--; if (A.S.ui.calM < 0) { A.S.ui.calM = 11; A.S.ui.calY--; } store.save(); A.render(); break;
      case "calNext": A.S.ui.calM++; if (A.S.ui.calM > 11) { A.S.ui.calM = 0; A.S.ui.calY++; } store.save(); A.render(); break;
      case "calDay": {
        const key = el.dataset.date;
        const log = A.S.logs[key] || {};
        const st = E.dayStatus(log, A.S.plan);
        const workouts = log.workouts || [];
        const measures = V.METRICS.flatMap(metric => {
          const value = log.measures?.[metric.key] ?? (metric.key === "weight" ? log.weight : null);
          return value ? [`<div class="meal-line"><span class="mn">${metric.icon} ${metric.name}</span><span class="mk">${V.esc(value)} ${metric.unit}</span></div>`] : [];
        });
        const details = V.hasDailyRecord(log) ? `
          <div class="meal-line"><span class="mn">🏃 运动</span><span class="mk">${workouts.length ? workouts.reduce((total, w) => total + w.min, 0) + "分钟" : "未记录"}</span></div>
          ${workouts.map(w => `<div class="meal-line"><span class="mn">${V.esc(w.name)}${w.note ? `<span class="small workout-note">${V.esc(w.note)}</span>` : ""}${V.workoutMoveDetails(w)}</span><span class="mk">${w.min}分钟</span></div>`).join("")}
          <div class="meal-line"><span class="mn">🍎 饮食</span><span class="mk">${(log.diet || []).length}条 · ${(log.diet || []).reduce((a, b) => a + b.kcal, 0)}kcal</span></div>
          <div class="meal-line"><span class="mn">💧 饮水</span><span class="mk">${(log.water || []).reduce((a, b) => a + b.ml, 0)}ml</span></div>
          ${measures.join("")}
          ${log.photos ? `<div class="meal-line"><span class="mn">📸 身材记录</span><span class="mk">${V.esc(log.photos)} 张</span></div>` : ""}
          ${st.full ? '<div class="sub" style="margin-top:8px">🎉 这一天三环全亮！</div>' : ""}`
          : '<div class="empty-tip">这天暂无记录</div>';
        A.showSheet(`<div class="grab"></div><h3 style="margin:4px 0">${V.esc(key)} 的记录</h3>${Growth.digest(key)}${details}
        ${key <= A.todayKey() ? `<button class="fd-btn" data-action="fdDiary|${V.esc(key)}">随手记 / 补日记</button>` : ""}`);
        break;
      }
      case "repSeg": A.S.ui.repSeg = el.dataset.v; store.save(); A.render(); break;
      case "repMetric": A.S.ui.repMetric = el.dataset.v; store.save(); A.render(); break;

      /* 身材记录（进阶）：自由拍照 + 三围 */
      case "openPhoto": A.showSheet(V.sheetPhotoTake()); break;
      case "openInstall": A.showSheet(V.sheetInstall()); break;
      case "photoPick": { const f = $("#ph-file"); if (f) f.click(); break; }
      case "openAlbum": A.navigate("album"); break;
      case "photoReveal": {
        A.S.ui.revealPhoto = !A.S.ui.revealPhoto;
        store.save(); A.render();
        break;
      }
      case "photoView": {
        const rec = (A.photoCache || []).find(p => p.id === el.dataset.id);
        if (!rec) break;
        const log = A.S.logs[rec.date] || {};
        A.showSheet(`<div class="grab"></div><h3 style="margin:4px 0">📸 ${rec.date}</h3>
          <img src="${rec.data}" style="width:100%;border-radius:14px" alt="身材照">
          <div class="small" style="margin:6px 0 10px">${log.measures && log.measures.weight ? "当日体重 " + log.measures.weight + "kg · " : ""}${(log.measures && log.measures.waist) ? "腰围 " + log.measures.waist + "cm" : ""} · 仅存于本机</div>
          <div class="mbtns"><button class="btn ghost" data-action="closeSheet">关闭</button>
          <button class="btn danger" data-action="photoDel" data-id="${rec.id}">删除</button></div>`);
        break;
      }
      case "photoDel": {
        const id = el.dataset.id;
        const rec = (A.photoCache || []).find(p => p.id === id);
        PhotoDB.del(id).then(() => {
          if (rec) {
            const log = A.S.logs[rec.date];
            if (log && log.photos) { log.photos--; if (log.photos <= 0) delete log.photos; store.save(); }
          }
          return refreshPhotoCache();
        }).then(() => {
          A.closeSheet(); A.render();
          A.toast("已删除");
        });
        break;
      }
      case "openCompare": {
        if (!A.photoCache || A.photoCache.length < 2) { A.toast("至少需要两张照片才能对比哦"); break; }
        A.showSheet(V.sheetCompare());
        break;
      }
      case "compareGo": {
        const a = $("#cmp-a"), b = $("#cmp-b");
        if (!a || !b || !a.value || !b.value || a.value === b.value) { A.toast("请选择两张不同的照片"); break; }
        A.showSheet(V.sheetCompareResult(a.value, b.value));
        break;
      }
      case "openMeasure": A.showSheet(V.sheetMeasure()); break;
      case "cmpShare": {
        (async () => {
          try {
            const list = A.photoCache || [];
            const a = list.find(p => p.id === el.dataset.a), b = list.find(p => p.id === el.dataset.b);
            if (!a || !b) { A.toast("照片找不到了"); return; }
            A.toast("正在生成分享图…");
            const M = window.Views.METRICS;
            /* canvas 合成：600x1000 */
            const cv = document.createElement("canvas");
            cv.width = 600; cv.height = 1000;
            const x = cv.getContext("2d");
            const grad = x.createLinearGradient(0, 0, 0, 1000);
            grad.addColorStop(0, "#FFE9F0"); grad.addColorStop(0.55, "#F6F7FB"); grad.addColorStop(1, "#EAF3FF");
            x.fillStyle = grad; x.fillRect(0, 0, 600, 1000);
            x.fillStyle = "#2B2F3A"; x.font = "800 44px sans-serif"; x.textAlign = "center";
            x.fillText("30天，换一个自己", 300, 90);
            const days = Math.round((new Date(b.date) - new Date(a.date)) / 86400000);
            x.fillStyle = "#8A90A3"; x.font = "500 24px sans-serif";
            x.fillText(a.date + " → " + b.date + " · " + days + " 天", 300, 130);
            /* 两张照片并排（白底卡片） */
            const loadImg = src => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
            const [ia, ib] = await Promise.all([loadImg(a.data), loadImg(b.data)]);
            const iw = 240, ih = 320, iy = 170;
            for (const [im, ix, tag, tagBg] of [[ia, 44, "之前", "#8A90A3"], [ib, 316, "之后", "#FF6FA5"]]) {
              x.fillStyle = "#FFFFFF"; x.beginPath();
              if (x.roundRect) x.roundRect(ix - 8, iy - 8, iw + 16, ih + 16, 20); else x.rect(ix - 8, iy - 8, iw + 16, ih + 16);
              x.fill();
              x.save(); x.beginPath();
              if (x.roundRect) x.roundRect(ix, iy, iw, ih, 14); else x.rect(ix, iy, iw, ih);
              x.clip();
              const sc = Math.max(iw / im.width, ih / im.height);
              x.drawImage(im, ix + (iw - im.width * sc) / 2, iy + (ih - im.height * sc) / 2, im.width * sc, im.height * sc);
              x.restore();
              x.fillStyle = tagBg; x.beginPath();
              if (x.roundRect) x.roundRect(ix + 8, iy + 10, 76, 34, 10); else x.rect(ix + 8, iy + 10, 76, 34);
              x.fill();
              x.fillStyle = "#fff"; x.font = "800 20px sans-serif"; x.fillText(tag, ix + 18, iy + 34);
            }
            /* 差值清单 */
            const ma = (A.S.logs[a.date] || {}).measures || {};
            const mb = (A.S.logs[b.date] || {}).measures || {};
            let yy = 550;
            M.forEach(m => {
              const va = m.key === "weight" ? (ma.weight || (A.S.logs[a.date] || {}).weight) : ma[m.key];
              const vb = m.key === "weight" ? (mb.weight || (A.S.logs[b.date] || {}).weight) : mb[m.key];
              if (!va || !vb) return;
              const diff = Math.round((vb - va) * 10) / 10;
              x.textAlign = "left";
              x.fillStyle = "#4A5063"; x.font = "500 26px sans-serif";
              x.fillText(m.icon + " " + m.name, 70, yy);
              x.textAlign = "center";
              x.fillStyle = "#8A90A3"; x.font = "400 24px sans-serif";
              x.fillText(va + " → " + vb + m.unit, 320, yy);
              x.fillStyle = diff <= 0 ? "#34C98E" : "#FF7A3D"; x.font = "800 28px sans-serif";
              x.fillText((diff > 0 ? "+" : "") + diff + m.unit, 530, yy);
              yy += 52;
            });
            /* 二维码 + 标语 */
            try {
              const qr = qrcode(0, "M");
              qr.addData("https://xyxmagicbook.github.io/fitday/");
              qr.make();
              const qc = document.createElement("canvas");
              const qn = qr.getModuleCount(); const qs = 3.4;
              qc.width = qc.height = qn * qs + 16;
              const qx = qc.getContext("2d");
              qx.fillStyle = "#FFFFFF"; qx.fillRect(0, 0, qc.width, qc.height);
              qx.fillStyle = "#2B2F3A";
              for (let r = 0; r < qn; r++) for (let c = 0; c < qn; c++) if (qr.isDark(r, c)) qx.fillRect(c * qs + 8, r * qs + 8, qs, qs);
              x.drawImage(qc, 40, 990 - qc.height - 14);
              x.textAlign = "left";
              x.fillStyle = "#8A90A3"; x.font = "600 20px sans-serif";
              x.fillText("扫码免费开同款", 40, 985);
            } catch (e) { }
            x.textAlign = "right";
            x.fillStyle = "#C2C7D6"; x.font = "400 20px sans-serif";
            x.fillText("由 FitDay 燃动日记生成", 560, 985);
            x.textAlign = "center";
            const url = cv.toDataURL("image/png");
            App.showModal(`<h4>🖼 分享图已生成</h4>
              <img src="${url}" style="width:100%;border-radius:14px;margin-bottom:14px">
              <a class="btn" href="${url}" download="fitday-compare.png" style="text-decoration:none">保存图片（发朋友圈/小红书）</a>
              <button class="btn ghost" data-action="closeModal" style="margin-top:10px">关闭</button>`);
          } catch (e) { A.toast("生成失败：" + e.message); }
        })();
        break;
      }
      case "saveMeasure": {
        const log = A.todayLog();
        const vals = {};
        for (const { key, name } of V.METRICS) {
          const value = ($("#ms-" + key)?.value || "").trim();
          if (!value) continue;
          const number = Number(value);
          if (key === "fatPct" && number > 100) return A.toast("体脂率不能超过 100%");
          if (!Number.isFinite(number) || number <= 0) return A.toast("请填写有效的" + name);
          vals[key] = number;
        }
        if (!Object.keys(vals).length) return A.toast("至少填一项哦");
        const previous = { ...log };
        log.measures = { ...log.measures, ...vals };
        if (vals.weight) log.weight = vals.weight;
        if (!store.save()) {
          for (const key of ["measures", "weight"]) {
            if (Object.hasOwn(previous, key)) log[key] = previous[key];
            else delete log[key];
          }
          return A.toast("保存失败，请重试");
        }
        A.closeSheet(); A.render();
        A.toast("体型数据已记录 📏", true);
        break;
      }
      case "saveWeight": {
        const v = +($("#weight-in") || {}).value;
        if (!v || v < 25 || v > 300) return A.toast("请输入正确体重");
        const log = A.todayLog();
        log.weight = v;
        if (log.measures?.weight) log.measures.weight = v;
        A.S.profile.weight = v;
        A.S.plan = E.buildPlan(A.S.profile);
        store.save(); A.render();
        A.toast("体重已记录，计划热量同步更新为 " + A.S.plan.intake + "kcal");
        break;
      }
      case "makePoster": A.makePoster(); break;

      /* AI教练 */
      case "coachQuick": sendCoach(el.dataset.v); break;
      case "coachSend": sendCoach(($("#coach-input") || {}).value); break;

      /* 我的 */
      case "editProfile":
        FitUI._pfDays = String(A.S.profile.days || "1,3,5").split(",").map(s => parseInt(s, 10)).filter(n => n >= 0 && n <= 6);
        A.showSheet(V.sheetProfile()); break;
      case "pfDay": {
        const day = +el.dataset.v;
        const arr = FitUI._pfDays;
        if (arr.includes(day)) {
          if (arr.length <= 2) { A.toast("至少留2天哦"); break; }
          FitUI._pfDays = arr.filter(x => x !== day);
        } else {
          if (arr.length >= 6) { A.toast("留一天休息吧🌱"); break; }
          FitUI._pfDays = [...arr, day].sort((a, b) => a - b);
        }
        A.showSheet(V.sheetProfile()); break;
      }
      case "pfDayTime": {
        const p = A.S.profile;
        if (!p.dayTimes) p.dayTimes = {};
        p.dayTimes[+el.dataset.wd] = el.dataset.v;
        store.save(); A.showSheet(V.sheetProfile()); break;
      }
      case "saveProfile": {
        const p = A.S.profile;
        const name = $("#pf-name").value.trim();
        const age = +$("#pf-age").value, h = +$("#pf-height").value, w = +$("#pf-weight").value;
        if (!name) return A.toast("昵称不能为空");
        if (!age || !h || !w) return A.toast("请填写完整");
        Object.assign(p, {
          name, sex: $("#pf-sex").value, age, height: h, weight: w,
          level: $("#pf-level").value, goal: $("#pf-goal").value,
          days: (FitUI._pfDays || []).join(","), daysPerWeek: (FitUI._pfDays || []).length,
          timePref: $("#pf-trainPref").value, trainPref: $("#pf-trainPref").value,
          equip: $("#pf-equip").value,
          activity: $("#pf-activity").value
        });
        if (!p.dayTimes) p.dayTimes = {};
        if (!p.dayTimesExact) p.dayTimesExact = {};
        document.querySelectorAll("input[data-role=pfExact]").forEach(inp => {
          if (inp.value) p.dayTimesExact[inp.dataset.wd] = inp.value;
          else delete p.dayTimesExact[inp.dataset.wd];
        });
        A.S.plan = E.buildPlan(p);
        store.save();
        A.closeSheet(); A.render();
        A.toast("档案已更新，计划已重新生成 ✓", true);
        break;
      }
      case "regenPlan":
        A.showModal(`<h4>重新生成计划？</h4><div class="mp">将按当前档案重新计算热量与课表，历史记录不受影响。</div>
          <div class="mbtns"><button class="btn ghost" data-action="closeModal">取消</button>
          <button class="btn" data-action="regenPlanGo">重新生成</button></div>`);
        break;
      case "regenPlanGo":
        A.S.plan = E.buildPlan(A.S.profile);
        store.save(); A.closeModal(); A.render();
        A.toast("计划已重新生成 ✓", true);
        break;
      case "openRemind":
        A.askNotifPermission();
        A.showSheet(V.sheetRemind()); break;
      case "testRemind": A.notify("测试提醒：该喝水啦💧 FitDay提醒正常工作！", true); break;
      case "openData": A.showSheet(V.sheetData()); break;
      case "exportData": {
        (async () => {
          try {
            A.toast("正在打包备份（含照片）…", true);
            const photos = (App.photoCache && App.photoCache.length) ? App.photoCache : await refreshPhotoCache();
            const payload = JSON.parse(JSON.stringify(App.S));
            payload.photos = photos.map(p => ({ date: p.date, data: p.data, takenAt: p.takenAt }));
            const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
            const a = document.createElement("a");
            a.href = URL.createObjectURL(blob);
            a.download = "fitday-backup-" + A.todayKey() + ".json";
            a.click();
            A.toast("备份已导出（含 " + photos.length + " 张照片）✓", true);
          } catch (e) { A.toast("导出失败：" + e.message); }
        })();
        break;
      }
      case "importData": { const f = $("#import-file"); if (f) f.click(); break; }
      case "clearData":
        A.showModal(`<h4>清空所有数据？</h4><div class="mp">档案、记录、计划将全部删除且无法恢复。建议先导出备份。</div>
          <div class="mbtns"><button class="btn ghost" data-action="closeModal">取消</button>
          <button class="btn danger" data-action="clearDataGo">确认清空</button></div>`);
        break;
      case "clearDataGo":
        localStorage.removeItem("fitday_state");
        localStorage.removeItem("fitday_custom_foods");
        location.reload();
        break;
      case "about":
        A.showModal(`<h4>🔥 FitDay 燃动日记 · 版本 40</h4>
          <div class="mp">每一天的坚持，都在塑造更好的自己。<br><br>
          · 运动教学知识库：${window.EXERCISES.length}个动作详解<br>
          · 食物卡路里库：${window.allFoods().length}种常见食物<br>
          · 智能计划：Mifflin-St Jeor代谢公式 + 目标热量法<br>
          · 训练理论：渐进超负荷 / 推拉腿分化 / HIIT间歇<br><br>
          食物营养数据含公开营养资料的常见均值与菜品估算，实际数值随份量和做法变化。</div>
          <div class="mbtns"><button class="btn ghost" data-action="layoutCheck">检查底部布局</button><button class="btn" data-action="closeModal">好的</button></div>`);
        break;
      case "layoutCheck": {
        const viewport = window.visualViewport;
        const frame = $("#frame").getBoundingClientRect();
        const tabbar = $("#tabbar");
        const tab = tabbar.getBoundingClientRect();
        const metric = (label, value) => label + " " + Math.round(value) + " px";
        const lines = [
          "打开方式 " + (navigator.standalone ? "主屏幕网页 App" : "浏览器"),
          metric("屏幕高度", window.screen.height),
          metric("布局视口高度", window.innerHeight),
          metric("可视视口高度", viewport?.height ?? window.innerHeight),
          metric("可视视口顶部", viewport?.offsetTop ?? 0),
          metric("页面容器底端", frame.bottom),
          metric("导航栏底端", tab.bottom),
          "导航栏内边距 " + window.getComputedStyle(tabbar).paddingBottom
        ];
        A.showModal(`<h4>底部布局 · 版本 40</h4><pre class="mp layout-metrics">${V.esc(lines.join("\n"))}</pre>
          <button class="btn" data-action="closeModal">关闭</button>`);
        break;
      }
      /* 头像 */
      case "avatarOpen": A.showSheet(V.sheetAvatar()); break;
      case "avatarPick": { const f = $("#avatar-file"); if (f) f.click(); break; }      case "avatarReset": {
        delete A.S.profile.avatar;
        store.save();
        A.showSheet(V.sheetAvatar());
        A.render();
        A.toast("已恢复默认头像");
        break;
      }

      case "closeSheet": A.closeSheet(); break;
      case "closeModal": A.closeModal(); break;
    }
  }

  function foodGrams(value) {
    const grams = Math.round(Number(value));
    return Number.isSafeInteger(grams) && grams > 0 ? grams : 0;
  }

  function dietEntryFood(entry) {
    const basis = entry.nutritionBase || {
      basisGrams: foodGrams(entry.g) || 100,
      kcal: Number(entry.kcal) || 0, p: Number(entry.p) || 0,
      f: Number(entry.f) || 0, c: Number(entry.c) || 0
    };
    return {
      ...basis, id: entry.foodId, name: entry.name, icon: entry.icon,
      note: entry.estimated ? "估算" : "",
      portion: { name: "原记录", g: foodGrams(entry.g) || 100 }
    };
  }

  function openFoodSheet(food, edit) {
    const meal = edit?.entry.meal || FitUI.foodFilter.meal || App.guessMeal();
    FitUI.foodSheet = { food, meal, edit };
    App.showSheet(window.Views.sheetFood(food, meal, edit?.entry));
  }

  function makeDietEntry(food, g, meal) {
    const { kcal, p, f, c, basisGrams = 100 } = food;
    return {
      foodId: food.id, name: food.name, icon: food.icon, g, ...window.foodNutri(food, g), meal,
      nutritionBase: { kcal, p, f, c, basisGrams },
      estimated: /估算/.test(food.note || ""), t: new Date().toTimeString().slice(0, 5)
    };
  }

  function saveDiet(log, next) {
    const previous = log.diet;
    log.diet = next;
    if (store.save()) return true;
    if (previous) log.diet = previous;
    else delete log.diet;
    App.toast("保存失败，食物记录暂未变动");
    return false;
  }

  function finishDietChange(message) {
    App.closeSheet();
    const page = $("#app");
    const scrollTop = page.scrollTop;
    App.render();
    page.scrollTop = scrollTop;
    App.toast(message);
  }

  function openFoodBatch() {
    FitUI.foodSheet = null;
    App.showSheet(window.Views.sheetFoodBatch(FitUI.foodDraft));
    updateBatchKcal();
  }

  function updateBatchKcal() {
    const items = [...FitUI.foodDraft.items.values()];
    const info = $("#batch-kcal");
    if (!info) return;
    if (items.some(item => !foodGrams(item.grams))) {
      info.textContent = "请填写每样食物的份量";
      return;
    }
    const total = items.reduce((sum, { food, grams }) => sum + window.foodNutri(food, foodGrams(grams)).kcal, 0);
    info.textContent = "整餐约 " + total + " kcal";
  }

  function updateSheetKcal() {
    const food = FitUI.foodSheet?.food;
    const grams = foodGrams($("#sheet-grams")?.value);
    const info = $("#sheet-kcal");
    if (!food || !info) return;
    if (!grams) {
      info.textContent = "请输入大于 0 的克数";
      return;
    }
    const n = window.foodNutri(food, grams);
    info.textContent = "约 " + n.kcal + " kcal · 蛋白 " + n.p + "g";
  }

  function sendCoach(q) {
    q = (q || "").trim();
    if (!q) return;
    const A = App, S = A.S;
    if (!S.coachMsgs) S.coachMsgs = [];
    S.coachMsgs.push({ role: "me", text: q });
    const ctx = { log: A.todayLog(), plan: A.trainingPlan(), profile: S.profile, streak: A.streakObj(), logs: S.logs, cyc: A.cyc() };
    S.coachMsgs.push({ role: "ai", text: window.FitEngine.coachAnswer(q, ctx) });
    if (S.coachMsgs.length > 60) S.coachMsgs = S.coachMsgs.slice(-60);
    store.save();
    A.render();
    setTimeout(() => { const inp = $("#coach-input"); if (inp) inp.focus(); }, 50);
  }

  /* ============================================================
     事件绑定与启动
     ============================================================ */
  document.addEventListener("click", e => {
    const navEl = e.target.closest("[data-nav]");
    const actEl = e.target.closest("[data-action]");
    if (actEl) {
      const act = actEl.dataset.action;
      if (act === "setToggle") return; /* 由change事件处理 */
      e.preventDefault();
      dispatch(act, actEl);
      return;
    }
    if (navEl && !navEl.dataset.action) {
      App.navigate(navEl.dataset.nav);
    }
  });

  document.addEventListener("input", e => {
    const field = e.target.dataset?.woLift;
    if (WO?.mode === "strength" && (field === "weight" || field === "reps")) {
      const lift = WO.lifts[Number(e.target.dataset.b)];
      if (lift) { lift[field] = e.target.value; checkpointWorkout(false); }
    }
    if (e.target.id === "sheet-grams") updateSheetKcal();
    const item = FitUI.foodDraft?.items.get(e.target.dataset?.foodPortion);
    if (item) {
      item.grams = e.target.value;
      updateBatchKcal();
    }
  });

  document.addEventListener("change", e => {
    const el = e.target.closest("[data-action=setToggle]");
    if (el) {
      /* 生理期开关走专用逻辑 */
      if (el.dataset.k === "__cycle") {
        if (!App.S.cycles) App.S.cycles = { enabled: false, starts: [], periodLen: 5, cycleLen: 28 };
        App.S.cycles.enabled = el.checked;
        if (el.checked && !(App.S.cycles.starts || []).length) App.toast("开启后记得填最近一次月经开始日期 🌸");
        store.save(); App.showSheet(window.Views.sheetCycle());
        return;
      }
      App.S.settings[el.dataset.k] = el.checked;
      store.save();
      if (el.dataset.k === "remind" && el.checked) App.askNotifPermission();
      App.toast(el.checked ? "已开启 ✓" : "已关闭");
      if (el.dataset.k === "remind") App.render();
      return;
    }
    const exInp = e.target.closest("input[data-role=obExact]");
    if (exInp) {
      const d = App.S.ui.obData;
      if (!d.dayTimesExact) d.dayTimesExact = {};
      if (exInp.value) d.dayTimesExact[exInp.dataset.wd] = exInp.value;
      else delete d.dayTimesExact[exInp.dataset.wd];
      store.save();
    }
    const pfInp = e.target.closest("input[data-role=pfExact]");
    if (pfInp) {
      const p = App.S.profile;
      if (p) {
        if (!p.dayTimesExact) p.dayTimesExact = {};
        if (pfInp.value) p.dayTimesExact[pfInp.dataset.wd] = pfInp.value;
        else delete p.dayTimesExact[pfInp.dataset.wd];
        store.save();
      }
    }
  });

  document.addEventListener("keydown", e => {
    if (e.key === "Enter" && e.target && e.target.id === "coach-input") {
      sendCoach(e.target.value);
    }
    if (e.key === "Enter" && e.target && e.target.id === "weight-in") {
      const btn = document.querySelector("[data-action=saveWeight]");
      if (btn) btn.click();
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && WO) {
      WO.resumeOnModalClose = false;
      if (WO.rest || WO.mode === "timer") setWorkoutPaused(true);
      checkpointWorkout(false);
    }
  });
  window.addEventListener?.("pagehide", () => {
    if (WO) checkpointWorkout(false);
  });

  /* 初始化 */
  const saved = store.load();
  const today = new Date();
  App.S = saved || {
    profile: null,
    plan: null,
    settings: { remind: true, sound: true, train: true, water: true, meal: true, sleep: true, theme: "tangerine" },
    logs: {}, customFoods: [], coachMsgs: [], fired: {},
    cycles: { enabled: false, starts: [], periodLen: 5, cycleLen: 28 },
    ui: {
      obStep: 0, obData: { name: "", sex: "female", age: "", height: "", weight: "", level: "beginner", goal: "fatloss", days: "1,3,5", timePref: "evening", equip: "dumbbell", activity: "mid", dayTimes: {}, dayTimesExact: {} },
      calY: today.getFullYear(), calM: today.getMonth(), repSeg: "week", courseCat: "all"
    },
    ver: 3
  };
  if (!App.S.ui) App.S.ui = {};
  if (!App.S.settings) App.S.settings = {};
  if (!App.S.settings.theme) App.S.settings.theme = "tangerine";
  if (!App.S.cycles) App.S.cycles = { enabled: false, starts: [], periodLen: 5, cycleLen: 28 };
  if (!App.S.ui.obData) App.S.ui.obData = {};
  if (!App.S.ui.obData.dayTimes) App.S.ui.obData.dayTimes = {};
  if (!App.S.ui.obData.dayTimesExact) App.S.ui.obData.dayTimesExact = {};
  if (App.S.ui.calY === undefined) { App.S.ui.calY = today.getFullYear(); App.S.ui.calM = today.getMonth(); }
  if (!App.S.fired) App.S.fired = {};
  if (!App.S.trainingOverrides) App.S.trainingOverrides = {};
  const draft = App.S.workoutDraft;
  if (draft && (!draft.course || !Array.isArray(draft.steps) ||
    (draft.mode === "strength" ? !Array.isArray(draft.setDetails) || !Array.isArray(draft.lifts) : draft.mode !== "timer" || !draft.steps[draft.idx]))) {
    delete App.S.workoutDraft;
  }
  // A saved spinner has no running timer after a reload; return to a retryable step.
  if (!App.S.obDone && App.S.ui.obStep === 3.5) App.S.ui.obStep = 3;
  App.applyTheme(App.S.settings.theme);
  App.applyFont(App.S.settings.fontSize);
  /* 状态自愈：有档案无计划（如旧版本存档/生成中断）时自动重建 */
  if (App.S.profile && !App.S.plan) {
    App.S.plan = window.FitEngine.buildPlan(App.S.profile);
    App.S.ui.obStep = 0;
    App.S.obDone = true;
    App.seedCoach();
    store.save();
  }
  /* v1/v2/v3/v4 → v5 迁移：按档案重建计划（保留所有记录；力量日尽量沿用旧安排） */
  if (App.S.profile && App.S.plan && App.S.plan.planVer !== 5) {
    const p2 = App.S.profile;
    if (p2.days == null || p2.days === "") {
      const oldStrength = (App.S.plan.week || []).filter(d => d.type === "strength").map(d => d.wd);
      p2.days = (oldStrength.length >= 2 ? oldStrength : [0, 2, 4]).join(",");
    }
    if (!p2.timePref) p2.timePref = p2.trainPref || "evening";
    if (!p2.dayTimes) p2.dayTimes = {};
    if (!p2.dayTimesExact) p2.dayTimesExact = {};
    p2.daysPerWeek = String(p2.days).split(",").length;
    App.S.plan = window.FitEngine.buildPlan(p2);
    App.S.obDone = true;
    store.save();
  }
  App.render();
  refreshPhotoCache(); /* 预热照片缓存（进阶版） */

  setInterval(() => App.checkReminders(), 20000);

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "127.0.0.1" || location.hostname === "localhost")) {
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch(error => {
      console.warn("FitDay offline cache unavailable", error);
    });
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!window._swReloaded && App.S.ui.obStep !== 3.5 && !WO) {
        window._swReloaded = true;
        window.location.reload();
      }
    });
  }
})();

