// Cooperative deterministic test scheduler; no threads, Atomics, fibers or LV2 semantics.
export class FixtureScheduler {
  #jobs=[]; #tick=0; #running=false;
  get tick(){return this.#tick;}
  add(id,step){if(this.#running)throw new Error('Scheduler running');if(!Number.isInteger(id)||id<1||typeof step!=='function'||this.#jobs.some(j=>j.id===id)||this.#jobs.length>=64)throw new TypeError('Invalid job');this.#jobs.push({id,step,state:'ready',wake:0});}
  snapshot(){return this.#jobs.map(({id,state,wake})=>({id,state,wake}));}
  run(budget){if(this.#running)throw new Error('Scheduler running');if(!Number.isInteger(budget)||budget<1||budget>4096)throw new RangeError('Invalid budget');
    this.#running=true;let steps=0;
    try{while(steps<budget){const job=this.#jobs.find(j=>j.state==='ready'||(j.state==='sleep'&&j.wake<=this.#tick));
      if(!job){const wakes=this.#jobs.filter(j=>j.state==='sleep').map(j=>j.wake);if(!wakes.length)break;this.#tick=Math.min(...wakes);continue;}
      const index=this.#jobs.indexOf(job);this.#jobs.splice(index,1);this.#jobs.push(job);
      try{const action=job.step(this.#tick);if(action==='done')job.state='done';else if(action==='yield')job.state='ready';else if(action&&Number.isInteger(action.sleep)&&action.sleep>=1&&action.sleep<=4096){job.state='sleep';job.wake=this.#tick+action.sleep;}else job.state='fault';}catch{job.state='fault';}
      this.#tick++;steps++;
    }}finally{this.#running=false;}
    return {steps,tick:this.#tick,complete:this.#jobs.every(j=>j.state==='done'||j.state==='fault'),faults:this.#jobs.filter(j=>j.state==='fault').length};
  }
}
