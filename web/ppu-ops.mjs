// Bit 0 of the PowerPC CR is the most significant bit.
function compare(flags,field,x,y){
  const nibble=(x<y?8:x>y?4:2)|(flags.xer>>>31);
  const shift=28-4*field;
  flags.cr=((flags.cr&~(15<<shift))|(nibble<<shift))>>>0;
}

export function directTarget(pc,w){
  const op=w>>>26;
  if(op!==16 && op!==18)throw RangeError('Se esperaba salto directo');
  const displacement=op===18?(w<<6>>6)&~3:(w<<16>>16)&~3;
  return (w&2?0:pc)+displacement;
}

// Resolve one control transfer. A null result is a return to the host.
export function branch(flags,pc,w){
  const op=w>>>26, bo=w>>>21&31, bi=w>>>16&31;
  const indirect=op===19, xo=w>>>1&1023;
  if(![16,18,19].includes(op) || (indirect &&
    ((xo!==16 && xo!==528) || (xo===528 && !(bo&4)) || (w&0xe000))))
    throw RangeError('Salto no admitido');
  const old=xo===528?flags.ctr:flags.lr;
  let take=true;
  if(op!==18){
    if(!(bo&4)){
      flags.ctr=BigInt.asUintN(64,flags.ctr-1n);
      take=(flags.ctr===0n)===Boolean(bo&2);
    }
    if(!(bo&16))take=take && ((flags.cr>>>(31-bi))&1)===(bo>>3&1);
  }
  if(w&1)flags.lr=BigInt(pc+4);
  if(!take)return pc+4;
  if(indirect && xo===16 && old===0n && !(w&1))return null;
  const target=indirect?Number(old&~3n):directTarget(pc,w);
  if(target<0 || target>0xfffffffc)throw RangeError('Salto fuera de rango');
  return target;
}

const vx=new Map([[130,'vmaxuw'],[642,'vminuw'],[134,'vcmpequw'],[1284,'vnor'],
  [128,'vadduwm'],[1152,'vsubuwm'],[1220,'vxor'],[1028,'vand'],[1156,'vor']]);
export function vectorOpcode(word){
  if(word>>>26===4)return vx.get(word&2047);
}

export function executeWord({registers:r,fpr:f,flags,vmx},word,memory) {
  if (!(r instanceof BigUint64Array) || r.length!==32 || !(f instanceof Float64Array) ||
      f.length!==32 || !Number.isInteger(word) || word<0 || word>0xffffffff)
    throw RangeError('Contexto o instrucción no válida');
  const op=word>>>26, d=word>>>21&31, a=word>>>16&31, b=word>>>11&31;
  const imm=word&65535, signed=BigInt(word<<16>>16);
  switch(op){
    case 4:return vectorOp({vmx},vectorOpcode(word),d,a,b);
    case 10: case 11: {
      if(!flags || (d&2))break;
      const cast=op===10?BigInt.asUintN:BigInt.asIntN;
      compare(flags,d>>>2,cast(d&1?64:32,r[a]),op===10?BigInt(imm):signed);
      return;
    }
    case 14: r[d]=(a?r[a]:0n)+signed; return; // addi
    case 15: r[d]=(a?r[a]:0n)+(signed<<16n); return; // addis
    case 24: r[a]=r[d]|BigInt(imm); return; // ori
    case 25: r[a]=r[d]|(BigInt(imm)<<16n); return; // oris
    case 26: r[a]=r[d]^BigInt(imm); return; // xori
    case 32: case 34: case 36: case 38: case 40: case 42: case 44:
    case 58: case 62: {
      const ds=op>=58, update=ds && (word&1);
      const store=[36,38,44,62].includes(op);
      if(!memory || (ds && (word&2)) || (update && (!a || (!store && a===d))))break;
      const width=ds?8:op===34||op===38?1:op>=40?2:4;
      const address=(a?r[a]:0n)+(ds?signed&~3n:signed);
      if(address<0n || address+BigInt(width)>0x100000000n)throw RangeError('Dirección fuera de memoria');
      if(store){
        const bytes=new Uint8Array(8);
        new DataView(bytes.buffer).setBigUint64(0,r[d]);
        memory.write(Number(address),bytes.subarray(8-width));
      }else{
        let value=0n;
        for(const byte of memory.read(Number(address),width))value=(value<<8n)|BigInt(byte);
        r[d]=op===42?BigInt.asIntN(16,value):value;
      }
      if(update)r[a]=address;
      return;
    }
    case 31: {
      const xo=word>>>1&1023, base=xo&511;
      if([27,539,233,457,489].includes(xo)){
        if((word&1) && !flags)break;
        const shift=xo===27||xo===539, dest=shift?a:d;
        const n=r[b]&127n, x=r[a], y=r[b];
        let value;
        if(shift)value=n>=64n?0n:xo===27?r[d]<<n:r[d]>>n;
        else if(xo===233)value=x*y;
        else{
          if(!y || (xo===489 && x===(1n<<63n) && y===0xffffffffffffffffn))
            throw RangeError('División de 64 bits indefinida');
          value=xo===457?x/y:BigInt.asIntN(64,x)/BigInt.asIntN(64,y);
        }
        r[dest]=value;
        if(word&1)compare(flags,0,BigInt.asIntN(64,r[dest]),0n);
        return;
      }
      if(flags && (xo===339||xo===467) && !(word&1)){
        const name=({1:'xer',8:'lr',9:'ctr'})[a|(b<<5)];
        if(!name)break;
        if(xo===339)r[d]=BigInt(flags[name]);
        else flags[name]=name==='xer'?Number(r[d]&0xffffffffn):r[d];
        return;
      }
      if(![266,40,10].includes(base) || (!flags && ((word&1025)||base===10)))break;
      const x=r[a],y=r[b],sub=base===40;
      const value=sub?y-x:x+y;
      if(base===10)flags.xer=((flags.xer&~0x20000000)|(value>>64n?0x20000000:0))>>>0;
      if(xo&512){
        const sx=BigInt.asIntN(64,x),sy=BigInt.asIntN(64,y);
        const exact=sub?sy-sx:sx+sy;
        const overflow=BigInt.asIntN(64,exact)!==exact;
        flags.xer=((flags.xer&~0x40000000)|(overflow?0xc0000000:0))>>>0;
      }
      r[d]=value;
      if(word&1)compare(flags,0,BigInt.asIntN(64,r[d]),0n);
      return;
    }
    case 59:
    case 63: {
      const c=word>>>6&31, xo=word>>>1&31;
      if((word&1) || (xo===25?b:c))break;
      let result;
      if(xo===21)result=f[a]+f[b];
      else if(xo===20)result=f[a]-f[b];
      else if(xo===25)result=f[a]*f[c];
      else if(xo===18)result=f[a]/f[b];
      else break;
      f[d]=op===59?Math.fround(result):result;
      return;
    }
  }
  throw RangeError('Instrucción no admitida');
}

export function vector(frame,index){
  if(!Number.isInteger(index)||index<0||index>=32||frame.vmx?.length!==512)
    throw RangeError('Registro VMX inválido');
  return new DataView(frame.vmx.buffer,frame.vmx.byteOffset+16*index,16);
}

export function vectorOp(frame,op,d,a,b){
  const out=vector(frame,d), x=vector(frame,a), y=vector(frame,b);
  for(let i=0;i<16;i+=4){
    const u=x.getUint32(i),v=y.getUint32(i);
    switch(op){
      case 'vadduwm':out.setUint32(i,u+v);break;
      case 'vsubuwm':out.setUint32(i,u-v);break;
      case 'vxor':out.setUint32(i,u^v);break;
      case 'vand':out.setUint32(i,u&v);break;
      case 'vmaxuw':out.setUint32(i,Math.max(u,v));break;
      case 'vminuw':out.setUint32(i,Math.min(u,v));break;
      case 'vcmpequw':out.setUint32(i,u===v?0xffffffff:0);break;
      case 'vnor':out.setUint32(i,~(u|v));break;
      case 'vor':out.setUint32(i,u|v);break;
      default:throw RangeError('Operación VMX no admitida');
    }
  }
}
