const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
function boot(saved) {
  const elements = new Map(), events = {}, timers = new Map();
  let serial = 0;
  const stored = new Map(saved ? [["fitday_state", JSON.stringify(saved)]] : []);
  let time = Date.now();
  class TestDate extends Date { static now() { return time; } }
  const element = key => {
    if (!elements.has(key)) elements.set(key, {innerHTML:'',textContent:'',value:'',dataset:{},focus(){},scrollIntoView(){},classList:{toggle(){},add(){},remove(){}},setAttribute(){},removeAttribute(){}});
    return elements.get(key);
  };
  const ctx = {console:{error(){},warn(){}},Date:TestDate,URL,
    navigator:{},location:{protocol:'http:',hostname:'test.invalid'},
    document:{querySelector:element,querySelectorAll:()=>[],documentElement:element('html'),addEventListener:(name,fn)=>events[name]=fn},
    localStorage:{getItem:key=>stored.get(key) ?? null,setItem:(key,value)=>stored.set(key,value)},
    setInterval:(fn,ms)=>{const id=++serial;timers.set(id,{fn,ms});return id;},clearInterval:id=>timers.delete(id),
    setTimeout:()=>0,clearTimeout(){}};
  ctx.window = ctx; vm.createContext(ctx);
  for (const file of ['data-foods','data-exercises','data-courses','data-videos','ex-anim','engine','achievements','views','growth','app']) vm.runInContext(read(`js/${file}.js`),ctx,{filename:`js/${file}.js`});
  return {
    ctx, element, getSaved:()=>JSON.parse(stored.get('fitday_state')),
    click(action,dataset={}){events.click({target:{closest:sel=>sel==='[data-action]'?{dataset:{action,...dataset}}:null},preventDefault(){}});},
    input(key,value,dataset={}){const target=element(key);target.id=key.slice(1);target.value=value;target.dataset=dataset;events.input({target});},
    finish(){for(let i=0;i<7;i++) for(const timer of [...timers.values()]) if(timer.ms===700)timer.fn();},
    advanceClock(ms){time += ms; for (const timer of [...timers.values()]) if (timer.ms===1000) timer.fn();}
  };
}
const profile = {name:'Regression',age:25,height:170,weight:65,sex:'female',goal:'recomp',days:'1,3,5',level:'beginner',activity:'mid',timePref:'evening',equip:'dumbbell',dayTimes:{},dayTimesExact:{}};
const env = boot();
let count = 0;
for(const goal of ['fatloss','muscle','keep','recomp']) for(const equip of ['none','dumbbell','gym']) for(const sex of ['female','male']) for(let mask=1;mask<127;mask++) {
 const days = Array.from({length:7},(_,i)=>i).filter(i=>mask&(1<<i));
 if(days.length<2||days.length>6)continue;
 const plan = env.ctx.FitEngine.buildPlan({...profile,goal,equip,sex,days:days.join(',')});
 assert.equal(plan.week.length,7);assert.equal(plan.week.filter(d=>d.type==='strength').length,days.length);
 assert.equal(plan.meals.length,4);assert.ok(Math.abs(plan.meals.reduce((s,m)=>s+m.pct,0)-1)<1e-10);
 assert.ok(plan.meals.every(m=>Number.isFinite(m.kcal)));count++;
}
Object.assign(env.ctx.App.S.ui,{obStep:3,obData:{...profile}});
env.click('obGen');assert.equal(env.ctx.App.S.ui.obStep,3.5);env.finish();
assert.equal(env.ctx.App.S.ui.obStep,4);assert.match(env.element('#app').innerHTML,/你的计划已就绪/);
const completed = env.getSaved();
env.click('obFinish');assert.equal(env.ctx.App.S.obDone,true);assert.ok(env.element('#app').innerHTML.length>100);
assert.equal(boot(env.getSaved()).ctx.App.S.plan.goal,'recomp');
const fail = boot();Object.assign(fail.ctx.App.S.ui,{obStep:3,obData:{...profile}});
const build = fail.ctx.FitEngine.buildPlan;fail.ctx.FitEngine.buildPlan=()=>{throw Error('injected failure');};
fail.click('obGen');fail.finish();assert.equal(fail.ctx.App.S.ui.obStep,3);assert.equal(fail.ctx.App.S.profile,null);
assert.match(fail.element('#toast').textContent,/重试/);assert.equal(fail.getSaved().ui.obData.name,profile.name);
fail.ctx.FitEngine.buildPlan=build;fail.click('obGen');fail.finish();assert.equal(fail.ctx.App.S.ui.obStep,4);
const savedSpinner=JSON.parse(JSON.stringify(completed));savedSpinner.profile=null;savedSpinner.plan=null;savedSpinner.ui.obStep=3.5;
assert.equal(boot(savedSpinner).ctx.App.S.ui.obStep,3);
const partial=JSON.parse(JSON.stringify(completed));partial.plan=null;partial.logs={'2026-11-01':{water:[{ml:300}]}};
const recovered=boot(partial);assert.equal(recovered.ctx.App.S.obDone,true);assert.equal(recovered.ctx.App.S.logs['2026-11-01'].water[0].ml,300);

const firstRun = boot();
firstRun.click('obNext');
for (const [field, value] of Object.entries({name:'测试档案', age:'24', height:'170', weight:'65'})) {
  firstRun.element('#ob-' + field).value = value;
}
firstRun.click('obSet', {k:'sex', v:'male'});
assert.match(firstRun.element('#app').innerHTML, /value="测试档案"/);
assert.match(firstRun.element('#app').innerHTML, /id="ob-weight" value="65"/);
firstRun.click('obNext');
firstRun.click('obSet', {k:'goal', v:'recomp'});
firstRun.click('obNext');
firstRun.click('obGen');
firstRun.finish();
assert.match(firstRun.element('#app').innerHTML, /data-action="planDay" data-wd="1"/);
assert.doesNotMatch(firstRun.element('#app').innerHTML, /女生三分化/);
firstRun.click('planDay', {wd:'1'});
assert.match(firstRun.element('#sheet').innerHTML, /周二 · 胸\+手臂/);
assert.doesNotMatch(firstRun.element('#sheet').innerHTML, /data-action="startPlanDay/);
firstRun.click('closeSheet');
firstRun.click('obFinish');

const app = firstRun.ctx.App;
app.weekdayIdx = () => 3; // Thursday: exercise on Monday must still use Monday's plan.
assert.ok(firstRun.element('#app').innerHTML.indexOf('today-log-actions') < firstRun.element('#app').innerHTML.indexOf('mascot-card'));
firstRun.click('customPlanOpen|0');
assert.match(firstRun.element('#sheet').innerHTML, /周一的训练安排/);
firstRun.element('#custom-title').value = '我的自定义力量';
firstRun.element('#custom-exercises').children = [{
  querySelector(selector) {
    const key = selector.match(/data-field=(\w+)/)[1];
    return { value: {name:'哑铃深蹲',sets:'2',reps:'10',rest:'45'}[key] };
  }
}];
firstRun.click('customPlanSave', {wd:'0'});
assert.equal(app.dayPlan(0).title, '我的自定义力量');
assert.equal(app.S.plan.week[0].type, 'active');
assert.equal(boot(firstRun.getSaved()).ctx.App.dayPlan(0).exercises[0].name, '哑铃深蹲');
firstRun.click('startPlanDay|0');
assert.match(firstRun.element('#wo').innerHTML, /我的自定义力量/);
assert.match(firstRun.element('#wo').innerHTML, /第 1 \/ 2 组/);
firstRun.click('woCompleteSet', {b:'0', s:'0'});
assert.match(firstRun.element('#wo').innerHTML, /下一组 · 第 2 \/ 2 组/);
assert.match(firstRun.element('#wo').innerHTML, /0:45/);
firstRun.click('woCompleteSet', {b:'0', s:'1'}); // Stale main-button action must not skip rest.
assert.equal(app.todayLog().workouts, undefined);
firstRun.advanceClock(10000);
assert.equal(firstRun.element('#rest-num').textContent, '0:35');
firstRun.click('woPause');
firstRun.advanceClock(90000);
assert.match(firstRun.element('#wo').innerHTML, /休息计时已暂停/);
assert.match(firstRun.element('#wo').innerHTML, /0:35/);
firstRun.click('woPause');
firstRun.advanceClock(35000);
assert.match(firstRun.element('#wo').innerHTML, /data-action="woCompleteSet" data-b="0" data-s="1"/);
firstRun.click('woCompleteSet', {b:'0', s:'1'});
assert.equal(app.todayLog().workouts[0].courseId, 'custom_0');

firstRun.click('startPlanDay|3');
firstRun.click('woFocus', {b:'1'});
assert.match(firstRun.element('#wo').innerHTML, /data-action="woCompleteSet" data-b="1" data-s="0"/);
firstRun.click('woCompleteSet', {b:'1', s:'0'});
firstRun.click('woSet', {b:'1', s:'0'});
assert.match(firstRun.element('#wo').innerHTML, /data-action="woCompleteSet" data-b="1" data-s="0"/);
firstRun.click('woCompleteSet', {b:'1', s:'0'});
firstRun.click('woSkipRest');
assert.match(firstRun.element('#wo').innerHTML, /data-action="woCompleteSet" data-b="1" data-s="1"/);
firstRun.click('woExit');
assert.match(firstRun.element('#modal').innerHTML, /结束并记录/);
firstRun.click('woFinishEarly');
assert.ok(app.todayLog().workouts.some(w => w.courseId === 'split_3'));

firstRun.click('startCourse|w16_recovery');
assert.match(firstRun.element('#wo').innerHTML, /wo-timer-dial/);
assert.match(firstRun.element('#wo').innerHTML, /data-action="woPause"/);
firstRun.advanceClock(1000);
assert.ok(firstRun.element('#wo-timer').textContent);
firstRun.click('woQuit');
firstRun.click('customPlanRest', {wd:'0'});
assert.equal(app.dayPlan(0).type, 'rest');
app.weekdayIdx = () => 0;
app.render();
assert.match(firstRun.element('#app').innerHTML, /今天休息/);
assert.match(firstRun.element('#app').innerHTML, /记运动/);
firstRun.click('customPlanReset', {wd:'0'});
assert.equal(app.dayPlan(0).type, 'active');

const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
const priorDate = app.dayKey(yesterday);
firstRun.click('workoutLogOpen');
for (const [field, value] of Object.entries({name:'爬楼', min:'20', date:priorDate, note:'实际运动 <20 分钟>'})) {
  firstRun.element('#manual-' + field).value = value;
}
firstRun.element('#manual-min').value = '0';
firstRun.click('workoutLogSave');
assert.equal(app.S.logs[priorDate], undefined);
firstRun.element('#manual-min').value = '20';
firstRun.click('workoutLogSave');
const restored = boot(firstRun.getSaved());
assert.equal(restored.ctx.App.S.logs[priorDate].workouts[0].min, 20);
restored.click('calDay', {date:priorDate});
assert.match(restored.element('#sheet').innerHTML, /爬楼/);
assert.match(restored.element('#sheet').innerHTML, /实际运动 &lt;20 分钟&gt;/);

const { EXERCISES, searchExercises, Views, FitUI } = restored.ctx;
assert.equal(new Set(EXERCISES.map(e => e.id)).size, EXERCISES.length);
assert.equal(EXERCISES.length, 122);
assert.ok(searchExercises('RDL').some(e => e.id === 'db_rdl'));
assert.ok(searchExercises('爬楼').some(e => e.id === 'stairs'));
assert.ok(searchExercises('坡走', {cat:'cardio', equip:'machine'}).some(e => e.id === 'incline_treadmill_walk'));
assert.equal(searchExercises('坡走', {cat:'strength'}).length, 0);
assert.ok(searchExercises('对侧伸展', {equip:'body'}).some(e => e.id === 'bird_dog'));
assert.ok(searchExercises('哑铃 背阔肌').some(e => e.id === 'chest_supported_db_row'));
const all = Views.exListHTML({limit:EXERCISES.length});
assert.equal((all.match(/class="exrow library-exercise"/g) || []).length, EXERCISES.length);
assert.doesNotMatch(all, /data-action="exerciseMore"/);
restored.ctx.App.navigate('fitness');
restored.click('fitnessSection|library');
assert.match(restored.element('#app').innerHTML, /动作库 · 122/);
assert.match(restored.element('#app').innerHTML, /查看更多（剩 98 个）/);
restored.click('exerciseMore');
assert.equal(FitUI.exerciseFilter.limit, 48);
FitUI.exSearch('椭圆机');
assert.equal(FitUI.exerciseFilter.limit, 24);
assert.match(restored.element('#ex-list').innerHTML, /椭圆机/);
for (const e of EXERCISES.filter(e => e.guideOnly)) {
  assert.ok(e.steps.length >= 3 && e.tips.length && e.mistakes.length && e.breath);
  const detail = Views.exercise(e.id);
  assert.match(detail, /动作步骤/);
  assert.doesNotMatch(detail, /exhero-fallback|data-action="startSingle"/);
}
assert.match(Views.exercise('squat'), /data-action="startSingle"/);
assert.match(Views.sheetCustomPlan(0), /value="杠铃臀推"/);

const { FOODS, searchFoods, App } = restored.ctx;
assert.equal(new Set(FOODS.map(food => food.id)).size, FOODS.length);
assert.equal(FOODS.length, 451);
assert.equal(searchFoods({cat:'all', query:'西红柿炒鸡蛋'})[0].id, 'tomato_egg');
assert.equal(searchFoods({cat:'canteen', query:'藕 汤'})[0].id, 'lotus_pork_soup');
assert.equal(searchFoods({cat:'fruit', query:'面窝'}).length, 0);
App.navigate('diet');
restored.click('foodCat', {v:'canteen'});
restored.click('moreFoods');
assert.equal(FitUI.foodFilter.limit, 16);
FitUI.foodSearch('面窝');
assert.equal(FitUI.foodFilter.limit, 8);
assert.match(restored.element('#food-results').innerHTML, /武汉面窝/);
restored.click('focusSearch', {meal:'午餐'});
restored.click('foodPick', {id:'wuhan_mianwo'});
assert.match(restored.element('#sheet').innerHTML, /aria-pressed="true" data-action="pickMeal" data-v="午餐"/);
assert.match(restored.element('#sheet').innerHTML, /半份 · 33g/);
restored.click('setGrams', {g:'33'});
assert.match(restored.element('#sheet-kcal').textContent, /约 100 kcal/);
restored.click('dietAddConfirm');
assert.equal(App.todayLog().diet.at(-1).meal, '午餐');
assert.equal(App.todayLog().diet.at(-1).g, 33);
assert.equal(App.todayLog().diet.at(-1).estimated, true);
assert.match(restored.element('#app').innerHTML, /value="面窝"/);
restored.click('clearFoodMeal');
restored.click('customFoodOpen');
restored.element('#cf-name').value = '自制 <无糖气泡水>';
restored.element('#cf-kcal').value = '0';
restored.click('customFoodSave');
const customFood = searchFoods({cat:'custom', query:'无糖气泡水'})[0];
assert.equal(customFood.kcal, 0);
assert.match(restored.element('#sheet').innerHTML, /自制 &lt;无糖气泡水&gt;/);
assert.equal(App.todayLog().diet.length, 1);
restored.input('#sheet-grams', '150');
assert.match(restored.element('#sheet-kcal').textContent, /约 0 kcal/);
restored.click('dietAddConfirm');
assert.equal(App.todayLog().diet.at(-1).foodId, customFood.id);
FitUI.foodSearch('');
restored.click('foodCat', {v:'all'});
const foodResults = restored.element('#food-results').innerHTML;
assert.ok(foodResults.indexOf(customFood.id) < foodResults.indexOf('wuhan_mianwo'));
assert.equal(boot(restored.getSaved()).ctx.App.todayLog().diet.at(-1).g, 150);

const dietDay = App.todayKey();
const dietLog = App.todayLog();
const originalTime = dietLog.diet[0].t;
restored.click('dietEdit', {idx:'0', date:dietDay});
assert.match(restored.element('#sheet').innerHTML, /id="sheet-grams" value="33"/);
restored.input('#sheet-grams', '66');
assert.match(restored.element('#sheet-kcal').textContent, /约 201 kcal/);
restored.click('pickMeal', {v:'晚餐'});
restored.click('dietAddConfirm');
assert.equal(dietLog.diet.length, 2);
assert.equal(dietLog.diet[0].meal, '晚餐');
assert.equal(dietLog.diet[0].g, 66);
assert.equal(dietLog.diet[0].t, originalTime);

dietLog.diet.push({ foodId:'missing_custom_food', name:'历史食堂自选菜', g:60, kcal:99, p:7.5, f:4, c:8, t:'12:00', meal:'午餐' });
const legacyIdx = String(dietLog.diet.length - 1);
for (const [grams, kcal] of [[1, 2], [60, 99]]) {
  restored.click('dietEdit', {idx:legacyIdx, date:dietDay});
  restored.input('#sheet-grams', String(grams));
  restored.click('dietAddConfirm');
  assert.equal(dietLog.diet.at(-1).kcal, kcal);
}
assert.equal(dietLog.diet.at(-1).g, 60);

restored.click('focusSearch', {meal:'午餐'});
restored.click('foodBatchStart');
restored.click('foodPick', {id:'rice'});
FitUI.foodSearch('藕汤');
restored.click('foodPick', {id:'lotus_pork_soup'});
restored.click('foodPick', {id:'wuhan_mianwo'});
assert.match(restored.element('#food-draft').innerHTML, /核对午餐（3 样）/);
restored.click('foodBatchReview');
restored.click('foodBatchRemove', {id:'wuhan_mianwo'});
assert.match(restored.element('#sheet').innerHTML, /保存这餐（2 样）/);
restored.input('#portion-rice', '100', {foodPortion:'rice'});
restored.input('#portion-lotus_pork_soup', '125', {foodPortion:'lotus_pork_soup'});
assert.match(restored.element('#batch-kcal').textContent, /整餐约 211 kcal/);
restored.click('closeSheet');
restored.click('foodBatchReview');
assert.match(restored.element('#sheet').innerHTML, /data-food-portion="rice" value="100"/);
const beforeBatch = dietLog.diet.length;
restored.input('#portion-rice', '', {foodPortion:'rice'});
restored.click('foodBatchSave');
assert.equal(dietLog.diet.length, beforeBatch);
restored.input('#portion-rice', '100', {foodPortion:'rice'});
const persist = restored.ctx.localStorage.setItem;
restored.ctx.localStorage.setItem = () => {throw Error('injected storage failure');};
restored.click('foodBatchSave');
assert.equal(dietLog.diet.length, beforeBatch);
assert.equal(FitUI.foodDraft.items.size, 2);
restored.ctx.localStorage.setItem = persist;
restored.click('foodBatchSave');
restored.click('foodBatchSave');
assert.equal(FitUI.foodDraft, null);
assert.equal(dietLog.diet.length, beforeBatch + 2);
assert.equal(dietLog.diet.at(-2).meal, '午餐');
assert.equal(dietLog.diet.at(-1).g, 125);
assert.equal(boot(restored.getSaved()).ctx.App.todayLog().diet.length, beforeBatch + 2);
restored.click('foodBatchStart');
restored.click('foodPick', {id:'rice'});
restored.click('foodBatchCancel');
assert.equal(FitUI.foodDraft, null);
assert.equal(dietLog.diet.length, beforeBatch + 2);

for(const file of fs.readdirSync(path.join(root,'js')).filter(f=>f.endsWith('.js')))new vm.Script(read('js/'+file),{filename:file});
const habits = boot(restored.getSaved());
const habitsApp = habits.ctx.App;
const recentDate = offset => {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return habitsApp.dayKey(date);
};
habitsApp.S.logs = {
  [recentDate(-7)]: {workouts:[{name:'窗外记录',min:10}]},
  [recentDate(-6)]: {water:[{ml:100}]},
  [recentDate(-5)]: {diet:[{name:'无糖饮料',kcal:0}]},
  [recentDate(-4)]: {measures:{thigh_l:56.4}},
  [recentDate(-3)]: {photos:1},
  [recentDate(-2)]: {diet:[],water:[]},
  [recentDate(1)]: {workouts:[{name:'未来记录',min:15}]}
};
habitsApp.render();
let home = habits.element('#app').innerHTML;
assert.match(home, /近 7 天记录.*已记 4 天/);
assert.equal((home.match(/class="recent-day /g) || []).length, 7);
assert.doesNotMatch(home, /查看今日记录|连续打卡\(天\)/);
habits.click('calDay', {date:recentDate(-4)});
assert.match(habits.element('#sheet').innerHTML, /56\.4 cm/);
habits.click('calDay', {date:recentDate(-2)});
assert.match(habits.element('#sheet').innerHTML, /这天暂无记录/);
habitsApp.logWorkout(null, '快走', 12, 0, '自记');
habitsApp.render();
home = habits.element('#app').innerHTML;
assert.match(home, /已记 5 天/);
assert.match(home, /查看今日记录/);
assert.match(home, /aria-current="date"/);
habits.click('calDay', {date:recentDate(0)});
assert.match(habits.element('#sheet').innerHTML, /快走/);
assert.match(habits.element('#sheet').innerHTML, /12分钟/);
assert.match(boot(habits.getSaved()).element('#app').innerHTML, /已记 5 天/);

const reuse = boot(restored.getSaved());
const reuseApp = reuse.ctx.App;
const copyDate = offset => {
  const day = new Date();
  day.setDate(day.getDate() + offset);
  return reuseApp.dayKey(day);
};
const riceEntry = {foodId:'rice', name:'米饭', g:100, kcal:116, p:2.6, f:0.3, c:25.9, meal:'午餐', t:'12:00'};
const lastLunch = [
  riceEntry,
  {...riceEntry, g:50, kcal:58, p:1.3, f:0.2, c:13},
  {name:'食堂自选菜', g:80, kcal:120, p:6, f:5, c:10, meal:'午餐', estimated:true}
];
reuseApp.S.logs = {
  [copyDate(0)]: {diet:[{...riceEntry, name:'今天已有记录'}]},
  [copyDate(-1)]: {diet:[{...riceEntry, meal:'晚餐', name:'昨天的晚餐'}]},
  [copyDate(-2)]: {diet:lastLunch},
  [copyDate(-3)]: {diet:[{...riceEntry, name:'更早的午餐'}]},
  [copyDate(1)]: {diet:[{...riceEntry, name:'未来记录'}]}
};
reuseApp.navigate('diet');
assert.match(reuse.element('#app').innerHTML, /复用上次午餐/);
reuse.click('foodReuseMeal', {meal:'午餐'});
const preview = reuse.element('#sheet').innerHTML;
assert.ok(preview.includes(copyDate(-2)));
assert.match(preview, /食堂自选菜/);
assert.doesNotMatch(preview, /今天已有记录|昨天的晚餐|更早的午餐|未来记录/);
assert.equal(reuse.ctx.FitUI.foodDraft.items.size, 3);
assert.equal(reuseApp.todayLog().diet.length, 1);
reuse.click('foodBatchCancel');
assert.equal(reuseApp.todayLog().diet.length, 1);
reuse.click('foodReuseMeal', {meal:'午餐'});
reuse.click('foodReuseMeal', {meal:'晚餐'});
assert.equal(reuse.ctx.FitUI.foodDraft.meal, '午餐');
reuse.click('foodBatchRemove', {id:'copy:1'});
reuse.input('#portion-copy:0', '50', {foodPortion:'copy:0'});
reuse.click('foodBatchSave');
reuse.click('foodBatchSave');
const savedCopy = reuse.getSaved().logs;
assert.equal(savedCopy[copyDate(0)].diet.length, 3);
assert.equal(savedCopy[copyDate(0)].diet[0].name, '今天已有记录');
assert.equal(savedCopy[copyDate(0)].diet[1].g, 50);
assert.equal(savedCopy[copyDate(0)].diet[1].kcal, 58);
assert.equal(savedCopy[copyDate(0)].diet[2].estimated, true);
assert.deepEqual(savedCopy[copyDate(-2)].diet, lastLunch);

const resume = boot(restored.getSaved());
const resumeApp = resume.ctx.App;
resumeApp.S.logs = {};
resumeApp.S.trainingOverrides[0] = {
  wd:0, type:'strength', custom:true, title:'臀腿训练', focus:'full',
  exercises:[{ex:'squat',name:'深蹲',sets:2,reps:10,rest:45}]
};
resume.click('startPlanDay|0');
resume.input('#test-weight', '32.5', {woLift:'weight', b:'0'});
resume.input('#test-reps', '8', {woLift:'reps', b:'0'});
resume.click('woCompleteSet', {b:'0', s:'0'});
resume.advanceClock(10000);
resume.click('woExit');
resume.click('woSuspend');
assert.match(resume.element('#app').innerHTML, /待继续的训练/);
assert.equal(resumeApp.todayLog().workouts, undefined);
const reloaded = boot(resume.getSaved());
assert.match(reloaded.element('#app').innerHTML, /继续训练/);
reloaded.click('startPlanDay|0');
assert.match(reloaded.element('#modal').innerHTML, /还有一场训练待继续/);
reloaded.click('woResume');
assert.match(reloaded.element('#wo').innerHTML, /1 \/ 2 组/);
assert.match(reloaded.element('#wo').innerHTML, /0:35/);
reloaded.click('woSkipRest');
assert.match(reloaded.element('#wo').innerHTML, /value="32\.5"/);
reloaded.input('#test-weight', '35', {woLift:'weight', b:'0'});
reloaded.input('#test-reps', '9', {woLift:'reps', b:'0'});
reloaded.click('woCompleteSet', {b:'0', s:'1'});
assert.equal(reloaded.getSaved().workoutDraft, undefined);
const reloadedApp = reloaded.ctx.App;
const workout = reloadedApp.todayLog().workouts[0];
assert.equal(workout.moves[0].sets[0].weight, 32.5);
assert.equal(workout.moves[0].sets[1].reps, 9);
reloaded.click('calDay', {date:reloadedApp.todayKey()});
assert.match(reloaded.element('#sheet').innerHTML, /35 kg × 9 次/);
reloaded.click('startPlanDay|0');
assert.match(reloaded.element('#wo').innerHTML, /填入上次/);
reloaded.click('woUseLast', {b:'0'});
assert.match(reloaded.element('#wo').innerHTML, /value="35"/);
assert.match(reloaded.element('#wo').innerHTML, /value="9"/);
reloaded.click('woCompleteSet', {b:'0', s:'0'});
reloaded.click('woSkipRest');
reloaded.click('woFinishEarly');
const dateYesterday = new Date();
dateYesterday.setDate(dateYesterday.getDate() - 1);
reloadedApp.S.logs[reloadedApp.dayKey(dateYesterday)] = {
  workouts:[{name:'上次臀腿', min:10, kcal:0, moves:[{key:'squat', name:'深蹲', sets:[{weight:30, reps:8}]}]}]
};
reloadedApp.todayLog().workouts.pop();
reloadedApp.navigate('weeklyReport');
assert.match(reloaded.element('#app').innerHTML, /力量训练进度/);
assert.match(reloaded.element('#app').innerHTML, /比上次多 1 组/);
reloaded.click('startCourse|w16_recovery');
for (let second = 0; second < 6; second++) reloaded.advanceClock(1000);
const timed = boot(reloaded.getSaved());
assert.equal(timed.getSaved().workoutDraft.elapsed, 5);
timed.click('woResume');
timed.click('woExit');
timed.click('woSuspend');
assert.equal(timed.getSaved().workoutDraft.elapsed, 5);
timed.click('woResume');
timed.click('woQuit');
assert.equal(timed.getSaved().workoutDraft, undefined);
assert.equal(timed.ctx.App.todayLog().workouts.length, 1);

const swap = boot(restored.getSaved());
const swapApp = swap.ctx.App;
swapApp.S.logs = {};
swapApp.S.trainingOverrides[0] = {
  wd:0, type:'strength', custom:true, title:'臀腿替换测试', focus:'full',
  exercises:[
    {ex:'squat', name:'徒手深蹲', sets:2, reps:10, rest:45},
    {ex:'barbell_hip_thrust', name:'杠铃臀推', sets:2, reps:12, rest:60}
  ]
};
swap.click('startPlanDay|0');
swap.click('woCompleteSet', {b:'0',s:'0'});
swap.click('woSwapApply', {b:'0',id:'smith_squat'});
assert.equal(swapApp.S.workoutDraft.course.blocks[0].ex, 'squat');
swap.input('#test-weight', '60', {woLift:'weight', b:'1'});
swap.click('woSwapOpen', {b:'1'});
assert.match(swap.element('#sheet').innerHTML, /哑铃臀推/);
assert.match(swap.element('#sheet').innerHTML, /器械臀推/);
assert.match(swap.element('#sheet').innerHTML, /臀桥/);
swap.click('woSwapFilter', {b:'1',equip:'body'});
assert.match(swap.element('#sheet').innerHTML, /臀桥/);
assert.doesNotMatch(swap.element('#sheet').innerHTML, /哑铃臀推|器械臀推/);
swap.click('woSwapApply', {b:'1',id:'db_bench_press'});
assert.equal(swapApp.S.workoutDraft.course.blocks[1].ex, 'barbell_hip_thrust');
const saveSwap = swap.ctx.localStorage.setItem;
swap.ctx.localStorage.setItem = () => { throw Error('injected storage failure'); };
swap.click('woSwapApply', {b:'1',id:'glute_bridge'});
assert.equal(swapApp.S.workoutDraft.course.blocks[1].ex, 'barbell_hip_thrust');
assert.equal(swapApp.S.workoutDraft.lifts[1].weight, '60');
swap.ctx.localStorage.setItem = saveSwap;
swap.click('woSwapApply', {b:'1',id:'glute_bridge'});
assert.equal(swapApp.S.workoutDraft.course.blocks[1].ex, 'glute_bridge');
assert.equal(swapApp.S.workoutDraft.course.blocks[1].sets, 2);
assert.equal(swapApp.S.workoutDraft.course.blocks[1].reps, 12);
assert.equal(swapApp.S.workoutDraft.course.blocks[1].rest, 60);
assert.equal(swapApp.S.workoutDraft.lifts[1].weight, '');
assert.equal(swapApp.S.workoutDraft.setsDone[0][0], true);
assert.equal(swapApp.S.workoutDraft.rest.b, 0);
const resumedSwap = boot(swap.getSaved());
const resumedSwapApp = resumedSwap.ctx.App;
resumedSwap.click('woResume');
assert.match(resumedSwap.element('#wo').innerHTML, /臀桥/);
resumedSwap.click('woSkipRest');
resumedSwap.input('#test-weight', '0', {woLift:'weight', b:'1'});
resumedSwap.input('#test-reps', '12', {woLift:'reps', b:'1'});
resumedSwap.click('woCompleteSet', {b:'1',s:'0'});
resumedSwap.click('woFinishEarly');
const swappedMoves = resumedSwapApp.todayLog().workouts[0].moves;
assert.equal(swappedMoves.find(move => move.key === 'glute_bridge').sets[0].reps, 12);
assert.equal(swappedMoves.some(move => move.key === 'barbell_hip_thrust'), false);
assert.equal(resumedSwapApp.dayPlan(0).exercises[1].ex, 'barbell_hip_thrust');

const alternatives = swap.ctx.exerciseAlternatives;
const expectedAlternatives = [
  ['machine_chest_press', 'body', 'pushup'],
  ['lat_pulldown', 'bars', 'pullup'],
  ['seated_cable_row', 'dumbbell', 'chest_supported_db_row'],
  ['db_shoulder_press', 'machine', 'machine_shoulder_press'],
  ['db_curl', 'band', 'band_biceps_curl'],
  ['triceps_pushdown', 'band', 'band_triceps_pressdown'],
  ['captains_chair', 'body', 'reverse_crunch'],
  ['dead_bug', 'body', 'bird_dog']
];
for (const [from, equip, to] of expectedAlternatives) {
  assert.ok(alternatives(from, equip).some(exercise => exercise.id === to), from);
}
assert.ok(!alternatives('lat_pulldown').some(exercise => exercise.id === 'db_row'));
assert.ok(!alternatives('db_shoulder_press').some(exercise => exercise.id === 'db_lateral_raise'));
assert.equal(alternatives('plank').length, 0);
const upper = boot(restored.getSaved());
const upperApp = upper.ctx.App;
upperApp.S.logs = {};
upperApp.S.trainingOverrides[0] = {
  wd:0, type:'strength', custom:true, title:'上肢替换测试', focus:'full',
  exercises:[{ex:'seated_cable_row', name:'坐姿划船', sets:2, reps:12, rest:60}]
};
upper.click('startPlanDay|0');
upper.click('woSwapOpen', {b:'0'});
upper.click('woSwapFilter', {b:'0',equip:'band'});
assert.match(upper.element('#sheet').innerHTML, /弹力带坐姿划船/);
assert.doesNotMatch(upper.element('#sheet').innerHTML, /胸托哑铃划船/);
upper.click('woSwapApply', {b:'0',id:'band_row'});
upper.click('woCompleteSet', {b:'0',s:'0'});
upper.click('woFinishEarly');
assert.equal(upperApp.todayLog().workouts[0].moves[0].key, 'band_row');
assert.equal(upperApp.dayPlan(0).exercises[0].ex, 'seated_cable_row');

const light = boot(restored.getSaved());
const lightApp = light.ctx.App;
const lightEngine = light.ctx.FitEngine;
const lightDate = lightApp.todayKey();
const lightYesterday = new Date();
lightYesterday.setDate(lightYesterday.getDate() - 1);
lightApp.S.logs = {
  [lightApp.dayKey(lightYesterday)]: {workouts:[{name:'上次训练', min:23}]},
  [lightDate]: {diet:[{meal:'午餐',kcal:0,p:0}, {meal:'午餐',kcal:250,p:12}]}
};
lightApp.S.cycles.enabled = false;
lightApp.weekdayIdx = () => 0;
lightApp.S.trainingOverrides[0] = {
  wd:0, type:'strength', custom:true, title:'臀腿训练', focus:'full',
  exercises:[{ex:'squat',name:'深蹲',sets:2,reps:10,rest:45}]
};
lightApp.render();
let lightHome = light.element('#app').innerHTML;
assert.match(lightHome, /最近一次.*上次训练/);
assert.match(lightHome, /data-action="workoutQuickOpen"/);
assert.match(lightHome, /<details class="home-extra">/);
assert.doesNotMatch(lightHome, /今日任务|吃得太少/);
assert.match(lightHome, /已记 1 餐/);
light.click('workoutQuickOpen');
assert.match(light.element('#sheet').innerHTML, /臀腿训练/);
assert.match(light.element('#sheet').innerHTML, /和上次一样 · 上次训练 23 分钟/);
assert.match(light.element('#sheet').innerHTML, /椭圆机/);
const optionIndex = name => String(lightApp.quickWorkout.options.findIndex(option => option.name === name));
light.click('workoutQuickSelect', {option:optionIndex('臀腿训练')});
assert.match(light.element('#sheet').innerHTML, /记 40 分钟/);
lightApp.quickWorkout.date = '2000-01-01';
light.click('workoutQuickSave', {min:'40'});
assert.equal(lightApp.todayLog().workouts, undefined);
light.click('workoutQuickOpen');
light.click('workoutQuickRepeat');
light.click('workoutQuickRepeat');
assert.equal(lightApp.todayLog().workouts.length, 1);
assert.equal(lightApp.todayLog().workouts[0].name, '上次训练');
assert.equal(lightApp.todayLog().workouts[0].min, 23);
assert.equal(lightApp.todayLog().workouts[0].manual, true);
assert.equal(lightApp.todayLog().workouts[0].moves, undefined);
assert.match(light.element('#app').innerHTML, /查看今日记录/);
light.click('customPlanRest', {wd:'0'});
assert.match(light.element('#app').innerHTML, /今天休息/);
assert.match(light.element('#app').innerHTML, /最近一次.*上次训练/);
light.click('workoutQuickOpen');
assert.doesNotMatch(light.element('#sheet').innerHTML, /和上次一样/);
light.click('workoutQuickSelect', {option:optionIndex('椭圆机')});
light.click('workoutQuickBack');
assert.match(light.element('#sheet').innerHTML, /今天做了什么/);
light.click('workoutQuickSelect', {option:optionIndex('跑步机坡走')});
light.element('#quick-workout-minutes').value = '32';
const persistQuick = light.ctx.localStorage.setItem;
light.ctx.localStorage.setItem = () => {throw Error('injected storage failure');};
light.click('workoutQuickSave', {min:'custom'});
assert.equal(lightApp.todayLog().workouts.length, 1);
light.ctx.localStorage.setItem = persistQuick;
light.click('workoutQuickSave', {min:'custom'});
light.click('workoutQuickSave', {min:'custom'});
assert.equal(lightApp.todayLog().workouts.length, 2);
assert.equal(lightApp.todayLog().workouts[1].min, 32);
assert.equal(lightApp.todayLog().workouts[1].name, '跑步机坡走');
lightApp.navigate('fitness');
assert.match(light.element('#app').innerHTML, /data-action="workoutQuickOpen"/);
light.click('workoutQuickOpen');
light.click('workoutLogOpen');
assert.match(light.element('#sheet').innerHTML, /记录已完成的运动/);
assert.equal(lightApp.quickWorkout, null);
const lightReload = boot(light.getSaved());
assert.equal(lightReload.ctx.App.todayLog().workouts.length, 2);
const lowLog = {diet:[{meal:'晚餐',kcal:0,p:0}]};
const highLog = {diet:[{meal:'午餐',kcal:6000,p:20}]};
for (const log of [lowLog,highLog]) {
  const ctx = {log,plan:lightApp.S.plan,profile:lightApp.S.profile,streak:null,cyc:null};
  const daily = lightEngine.coachDaily(log,ctx.plan,ctx.profile).map(tip => tip.text).join(' ');
  const answer = lightEngine.coachAnswer('今天吃了多少热量',ctx);
  assert.match(daily, /已记 1 餐/);
  assert.match(answer, /已记 1 餐/);
  assert.doesNotMatch(daily + answer, /太少|只吃|超目标|别加餐|还差|还剩/);
}
lightApp.navigate('diet');
assert.match(light.element('#app').innerHTML, /记录热量 · 每日计划参考/);
assert.doesNotMatch(light.element('#app').innerHTML, /还可吃|已超出/);

async function checkSW(){
 const events={},deleted=[],puts=[];let cacheName,assets,networkFail=false,networkStatus=200;
 const scope='https://example.test/fitday/';
 const cache={addAll:async a=>{assets=a;},put:async(req,res)=>puts.push(req.url),match:async req=>String(req).endsWith('index.html')?new Response('cached app'):undefined};
 const ctx={URL,Response,self:{registration:{scope},addEventListener:(n,fn)=>events[n]=fn,skipWaiting:async()=>{},clients:{claim:async()=>{}}},caches:{open:async name=>{cacheName=name;return cache;},keys:async()=>['fitday-cache-%2Ffitday%2F-v24','fitday-cache-%2Ffitday-pro%2F-v25','unrelated'],delete:async key=>deleted.push(key)},fetch:async()=>{if(networkFail)throw Error('offline');return new Response('online',{status:networkStatus});}};
 vm.createContext(ctx);vm.runInContext(read('sw.js'),ctx);
 let pending;events.install({waitUntil:p=>pending=p});await pending;
 const index=read('index.html');for(const match of index.matchAll(/(?:src|href)="((?:js|css)\/[^\"]+)"/g))assert.ok(assets.includes('./'+match[1]),match[1]);
 events.activate({waitUntil:p=>pending=p});await pending;assert.deepEqual(deleted,['fitday-cache-%2Ffitday%2F-v24']);
 async function request(url,mode='cors'){let response;const work=[];events.fetch({request:{url,method:'GET',mode},waitUntil:p=>work.push(p),respondWith:p=>response=p});if(!response)return;const result=await response;await Promise.all(work);return result;}
 assert.equal(await(await request(scope+'js/app.js?v=41')).text(),'online');assert.equal(puts.length,1);
 networkStatus=404;await request(scope+'missing.js');assert.equal(puts.length,1);
 networkFail=true;assert.equal(await(await request(scope+'deep','navigate')).text(),'cached app');assert.equal((await request(scope+'missing.js')).type,'error');
 assert.equal(await request('https://example.test/fitday-pro/'),undefined);
 assert.equal(cacheName,'fitday-cache-%2Ffitday%2F-v41');
}
checkSW().then(()=>console.log(`PASS: ${count} plan combinations; onboarding, reload, injected failure/retry, history preservation; food search, portions, meal assignment, custom food, record edits, batch save and retry; recent records, workout review, meal reuse, workout resume, load history, weekly comparison and lower-body, upper-body and core substitution, quick workout, repeat activity, and partial meal feedback; SW assets, cache isolation, offline fallback.`)).catch(error=>{console.error(error);process.exitCode=1;});

const measure = boot(restored.getSaved());
assert.match(measure.element('#app').innerHTML, /data-action="nav\|report".*体型追踪/);
measure.click('nav|report');
assert.match(measure.element('#app').innerHTML, /成长报告/);
assert.match(measure.element('#app').innerHTML, /data-action="openMeasure"/);
measure.click('openMeasure');
assert.match(measure.element('#sheet').innerHTML, /id="ms-thigh_l"/);
measure.element('#ms-thigh_l').value = '56.4';
measure.element('#ms-thigh_r').value = '56.1';
measure.click('saveMeasure');
const latestMeasure = measure.getSaved().logs[measure.ctx.App.todayKey()].measures;
assert.equal(latestMeasure.thigh_l, 56.4);
assert.equal(latestMeasure.thigh_r, 56.1);
measure.click('repMetric', {v:'thigh_l'});
assert.match(measure.element('#app').innerHTML, /56\.4\s*cm/);
measure.ctx.App.S.logs['2000-01-01'] = {measures:{thigh_l:57.1}};
measure.click('repSeg', {v:'month'});
assert.match(measure.element('#app').innerHTML, /<polyline points=/);
assert.match(measure.element('#app').innerHTML, />56\.4cm<\/text>/);

// Everyday modes, temporary plans, independent journals and workout history.
const daily = boot(light.getSaved());
const da = daily.ctx.App, growth = daily.ctx.Growth, now = da.todayKey();
da.S.logs = {};
da.weekdayIdx = () => 0;
const baseline = JSON.stringify(da.dayPlan(0));
daily.click('fdSelect|simple');
assert.doesNotMatch(daily.element('#app').innerHTML,/记饮食|记饮水|上次重量/);
assert.equal(boot(daily.getSaved()).ctx.Growth.mode(),'simple');
daily.click('fdSelect|train');
daily.click('fdPlan|rest');
assert.equal(growth.current().type,'rest');
assert.equal(da.todayLog().workouts,undefined);
daily.click('fdDiary');
daily.element('#fd-note').value='<b>休息一下</b>';
daily.click('fdSave|'+now);
assert.equal(da.todayLog().journal.note,'<b>休息一下</b>');
const persistDaily = daily.ctx.localStorage.setItem;
daily.ctx.localStorage.setItem=()=>{throw Error('full')};
daily.element('#fd-note').value='失败';
daily.click('fdSave|'+now);
assert.equal(da.todayLog().journal.note,'<b>休息一下</b>');
daily.ctx.localStorage.setItem=persistDaily;
daily.click('fdMonth');
assert.match(daily.element('#sheet').innerHTML,/0 次运动.*0 分钟/);
assert.match(daily.element('#sheet').innerHTML,/&lt;b&gt;/);
daily.click('fdGear|1');
assert.equal(da.S.settings.gear,1);
daily.click('fdGear|5');
assert.equal(da.S.settings.gear,1);
for(const name of ['light','15','20','home']){
 daily.click('fdPlan|'+name);
 const day=growth.current();
 assert.ok(day.exercises.length);
 if(+name)assert.ok(daily.ctx.Views.dayEst(day,60).min<=+name);
 if(name==='home')assert.ok(day.exercises.every(b=>daily.ctx.findEx(b.ex)));
 assert.equal(JSON.stringify(da.dayPlan(0)),baseline);
}
da.navigate('fitness');
assert.ok(daily.element('#app').innerHTML.includes('fdStart|'+now));
daily.click('fdStart|'+now);
assert.equal(da.S.workoutDraft.course.blocks.length,4);
const tracker = boot(light.getSaved());
const ta=tracker.ctx.App;
ta.S.logs={[now]:{workouts:[20,30,null].map(weight=>({name:'训练',min:10,moves:[{key:'squat',name:'深蹲',sets:[{weight,reps:8}]}]}))}};
tracker.click('fdMove|0');
assert.match(tracker.element('#sheet').innerHTML,/首次 20 kg.*最近 未填.*最高 30 kg/);
assert.match(tracker.element('#sheet').innerHTML,/polyline/);
ta.todayLog().diet=[{foodId:'rice',name:'米饭',g:100,kcal:116,p:3,f:1,c:26,meal:'早餐'}];
ta.navigate('diet');
tracker.click('fdStar|早餐');
tracker.click('fdStar|早餐');
assert.equal(ta.S.combos.length,1);
tracker.click('fdCombo|0');
tracker.click('foodBatchSave');
assert.equal(ta.todayLog().diet.length,2);
assert.equal(ta.todayLog().diet[1].kcal,116);
const healthData={rings:{},steps:new Map()};
tracker.ctx.Growth.parseHealth(['phone','watch','phone'].map(src=>`<Record type="HKQuantityTypeIdentifierStepCount" sourceName="${src}" startDate="${now} 10:00:00" value="10"/>`).join('')+`<ActivitySummary dateComponents="${now}" appleExerciseTime="12" activeEnergyBurned="81" activeEnergyBurnedUnit="kcal"/>`,healthData);
assert.equal(healthData.steps.get('phone')[now],20);
assert.equal(healthData.steps.get('watch')[now],10);
assert.equal(healthData.rings[now].min,12);
assert.equal(healthData.rings[now].kcal,81);
assert.match(tracker.ctx.Growth.newBest([{key:"squat",name:"深蹲",sets:[{weight:32}]}]),/新纪录 32 kg/);
assert.equal(tracker.ctx.Growth.newBest([{key:"squat",name:"深蹲",sets:[{weight:30}]}]),"");
tracker.click("openMeasure");
tracker.element("#ms-fatPct").value="26.5";
tracker.element("#ms-muscle").value="40";
tracker.element("#ms-skeletal").value="24";
tracker.click("saveMeasure");
assert.equal(ta.todayLog().measures.skeletal,24);
ta.navigate("report");
tracker.click("repMetric",{v:"muscle"});
assert.doesNotMatch(tracker.element("#app").innerHTML,/肌肉量减少.*继续保持/);
