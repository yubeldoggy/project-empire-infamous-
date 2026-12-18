// Synthetic session settings, not a game compatibility profile.
export const DEFAULT_CONFIG=Object.freeze({schema:1,maxSteps:64,traceLimit:64});
export function validateConfig(value={}){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!Object.hasOwn(DEFAULT_CONFIG,k)))throw new TypeError('Invalid config');
  const c={...DEFAULT_CONFIG,...value};
  if(c.schema!==1||!Number.isInteger(c.maxSteps)||c.maxSteps<1||c.maxSteps>4096||!Number.isInteger(c.traceLimit)||c.traceLimit<1||c.traceLimit>256)throw new RangeError('Invalid config values');
  return Object.freeze(c);
}
