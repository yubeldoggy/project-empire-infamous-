// Synthetic NV40 vectors verified with the pinned rsx_test_programs.h.
export const bytes=hex=>Uint8Array.from(hex.match(/../g),x=>parseInt(x,16));
export const vp=bytes('00801f400d00400043c0068180ff2160'+
  '00801f400d03400043c0068184ff2160'+'00801f400d08400043c006819dff2160');
export const color=bytes('3e010100c8011c9d0000000000000000');
export const swap=bytes('3e0101008c011c9d0000000000000000');
export const texture=bytes('9e011700c8011c9d0000000000000000');
