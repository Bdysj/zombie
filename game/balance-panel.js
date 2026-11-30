import {BALANCE_FIELDS,BalanceRules,DEFAULT_BALANCE} from './balance.js';
import {COMPARISON_SECONDS,compareSkillTrial} from './balance-preview.js';

const DRAFT_KEY = 'gardenBalanceDraft';
const METRICS = [
  ['attack','施法者面板攻击'], ['life','施法者初始生命'], ['shield','施法者初始护盾'],
  ['direct','本方直接伤害'], ['status','本方异常伤害'], ['critical','本方暴击命中'],
  ['taken','施法者承伤']
];
const number = new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2});

export class BalancePanel {
  constructor(anchor, {scenario, preview}) {
    this.scenario=scenario;
    this.preview=preview;
    this.root=document.createElement('details');
    this.root.className='balance-panel';
    this.root.innerHTML=`
      <summary>数值管理</summary>
      <p class="muted">草稿用于技能演示。两组演示使用相同的角色、星级、站位和随机种子。</p>
      <div class="balance-fields"></div>
      <div class="balance-actions">
        <button class="secondary-button" type="button" data-balance="baseline">播放基线</button>
        <button class="primary-button" type="button" data-balance="draft">播放草稿</button>
        <button class="secondary-button" type="button" data-balance="compare">对比 ${COMPARISON_SECONDS} 秒</button>
        <button class="secondary-button" type="button" data-balance="reset">重置草稿</button>
      </div>
      <p class="muted balance-feedback" role="status" hidden></p>
      <table class="balance-results" hidden>
        <caption>命中伤害含护盾吸收，承伤为施法者受到的伤害</caption>
        <thead><tr><th scope="col">指标</th><th scope="col">基线</th><th scope="col">草稿</th></tr></thead>
        <tbody></tbody>
      </table>`;
    anchor.after(this.root);
    this.fields=new Map();
    const grid=this.root.querySelector('.balance-fields');
    for(const spec of BALANCE_FIELDS){
      const label=document.createElement('label'),input=document.createElement('input');
      label.className='field';
      input.type='number';
      input.required=true;
      input.name=spec.key;
      input.min=spec.min;
      input.max=spec.max;
      input.step=spec.step;
      label.append(spec.label,input);
      grid.append(label);
      this.fields.set(spec.key,input);
      input.addEventListener('input',()=>{this.save();this.invalidate();});
    }
    let saved=DEFAULT_BALANCE;
    try {
      const stored=JSON.parse(localStorage.getItem(DRAFT_KEY));
      if(stored)saved=new BalanceRules(stored).config;
    } catch {}
    this.fill(saved);
    this.results=this.root.querySelector('table');
    this.feedback=this.root.querySelector('[role=status]');
    this.root.addEventListener('click',event=>{
      const action=event.target.closest('[data-balance]')?.dataset.balance;
      if(action)this.run(action);
    });
  }

  fill(values){for(const [key,input] of this.fields)input.value=values[key];}

  draft(report=false){
    const values={};
    for(const [key,input] of this.fields){
      if(!input.validity.valid){
        if(report)input.reportValidity();
        return null;
      }
      values[key]=input.valueAsNumber;
    }
    return new BalanceRules(values);
  }

  save(){
    const draft=this.draft();
    if(draft)try {localStorage.setItem(DRAFT_KEY,JSON.stringify(draft.config));} catch {}
  }

  message(text){
    this.feedback.textContent=text;
    this.feedback.hidden=!text;
  }

  invalidate(){
    if(this.results.hidden)return;
    this.results.hidden=true;
    this.message('设置已变更，请重新对比。');
  }

  sync(options){
    const key=JSON.stringify(options);
    if(this.scenarioKey!==undefined&&this.scenarioKey!==key)this.invalidate();
    this.scenarioKey=key;
  }

  run(action){
    if(action==='reset'){
      this.fill(DEFAULT_BALANCE);
      this.save();
      this.results.hidden=true;
      this.message('草稿已恢复为基线数值。');
      return;
    }
    const options=this.scenario();
    if(!options){this.message('先选择一张可演示技能的卡牌。');return;}
    if(action==='baseline'){
      this.preview(action);
      this.message('战场正在播放基线。');
      return;
    }
    const balance=this.draft(true);
    if(!balance)return;
    if(action==='draft'){
      this.preview(action,balance);
      this.message('战场正在播放草稿。');
      return;
    }
    const {baseline,draft}=compareSkillTrial(options,balance);
    const rows=METRICS.map(([key,label])=>{
      const row=document.createElement('tr'),name=document.createElement('th');
      name.scope='row';
      name.textContent=label;
      row.append(name);
      for(const value of [baseline[key],draft[key]]){
        const cell=document.createElement('td');
        cell.textContent=number.format(value);
        row.append(cell);
      }
      return row;
    });
    this.results.tBodies[0].replaceChildren(...rows);
    this.results.hidden=false;
    this.message(`同场景模拟 · 前 ${COMPARISON_SECONDS} 秒`);
    this.results.scrollIntoView({block:'nearest'});
  }
}
