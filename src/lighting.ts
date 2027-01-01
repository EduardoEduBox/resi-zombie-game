import * as THREE from 'three';

// Light and shadow cost more than anything else that is worked out for a pixel, textures included. three.js does all of it for
// each light, even where that is off, out of reach or behind the surface. These changes to its shaders leave that out, and
// give the same picture. Looking up a texture has to say how fine it is meant to be: otherwise the graphics card needs the
// neighbours of a pixel for that, and cannot skip it for some of them.

const chunk = THREE.ShaderChunk as Record<string, string>;
/** Changes part of a shader of three.js, and notices when another version no longer has it. */
function change(name: string, ...changes: [from: string | RegExp, to: string][]) {
  for (const [from, to] of changes) {
    const before = chunk[name];
    chunk[name] = before.replace(from, to);
    if (chunk[name] === before) console.warn(`three.js has changed: ${name} no longer has ${String(from).slice(0, 60)}`);
  }
}

change('lights_pars_begin',
  [/(light\.direction = directionalLight\.direction;\s*light\.visible = )true;/, '$1light.color != vec3( 0.0 );'],
  ['vec3 lVector = pointLight.position - geometryPosition;', 'if ( pointLight.color == vec3( 0.0 ) ) { light.visible = false; return; }\n\t\tvec3 lVector = pointLight.position - geometryPosition;'],
  ['vec3 lVector = spotLight.position - geometryPosition;', 'if ( spotLight.color == vec3( 0.0 ) ) { light.color = vec3( 0.0 ); light.visible = false; return; }\n\t\tvec3 lVector = spotLight.position - geometryPosition;']);

change('lights_fragment_begin',
  [/(get(?:Point|Spot|Directional)LightInfo\([^;]*;)/g, '$1\n\t\tdirectLight.visible = directLight.visible && dot( geometryNormal, directLight.direction ) > 0.0;'],
  // From afar the rooms are drawn beyond the reach of the shadows, where nothing would keep the sun out of them. Graphics without shadows have it in all rooms.
  [/(getDirectionalLightInfo\([^;]*;)/, '$1\n#if defined( SUNLESS ) && defined( USE_SHADOWMAP )\n\t\tdirectLight.visible = false;\n#endif'],
  [/directLight\.color \*= \( directLight\.visible && receiveShadow \) \? ([^;]*) : 1\.0;/g, 'if ( directLight.visible && receiveShadow ) directLight.color *= $1;'],
  [/spotLightCoord = vSpotLightCoord\[ i \][^#]*directLight\.color;\n/, `if ( directLight.visible ) {
				spotLightCoord = vSpotLightCoord[ i ].xyz / vSpotLightCoord[ i ].w;
				if ( all( lessThan( abs( spotLightCoord * 2. - 1. ), vec3( 1.0 ) ) ) ) directLight.color *= textureLod( spotLightMap[ SPOT_LIGHT_MAP_INDEX ], spotLightCoord.xy, 0.0 ).rgb;
			}
`],
  [/RE_Direct\( directLight,/g, 'if ( directLight.visible ) RE_Direct( directLight,']);

/** Five places on a round patch, which three.js works out again for every pixel. */
const disk = Array.from({ length: 5 }, (_, i) => { const r = Math.sqrt((i + 0.5) / 5), a = i * 2.399963229728653; return `vec2( ${(Math.cos(a) * r).toFixed(6)}, ${(Math.sin(a) * r).toFixed(6)} )`; });
const TURN = 'mat2 turned = mat2( cos( phi ), sin( phi ), - sin( phi ), cos( phi ) );';
/**
 * The edge of a shadow, evenly soft over five pixels of its picture, from nine looks at it whose places and weights follow
 * from where between the pixels one is ("Shadow Mapping Summary" by Ignacio Castaño). With the grain of the disk, or less
 * soft, one sees the pixels: as the sun moves, the edge jumps from one to the next, and trembles.
 */
const [SOFT_AT, SOFT_WEIGHT] = [(s: string) => `vec3( ( 3.0 - 2.0 * ${s} ) / ( 4.0 - 3.0 * ${s} ) - 2.0, ( 3.0 + ${s} ) / 7.0, ${s} / ( 1.0 + 3.0 * ${s} ) + 2.0 )`, (s: string) => `vec3( 4.0 - 3.0 * ${s}, 7.0, 1.0 + 3.0 * ${s} )`];
const SOFT = `vec2 spot = shadowCoord.xy * shadowMapSize + 0.5, whole = floor( spot ), part = spot - whole;
				whole -= 0.5;
				vec3 atX = ( whole.x + ${SOFT_AT('part.x')} ) * texelSize.x, atY = ( whole.y + ${SOFT_AT('part.y')} ) * texelSize.y, weightX = ${SOFT_WEIGHT('part.x')}, weightY = ${SOFT_WEIGHT('part.y')};
				shadow = ( ${['x', 'y', 'z'].map((y) => `weightY.${y} * ( ${['x', 'y', 'z'].map((x) => `weightX.${x} * textureLod( shadowMap, vec3( atX.${x}, atY.${y}, shadowCoord.z ), 0.0 )`).join(' + ')} )`).join(' + ')} ) / 144.0;`;
change('shadowmap_pars_fragment',
  [/shadow = \(\s*texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample[\s\S]*?\) \* 0\.2;/, `if ( shadowRadius <= 1.0 ) {\n\t\t\t\t${SOFT}\n\t\t\t\t} else {\n\t\t\t\t${TURN}\n\t\t\t\tshadow = ( ${disk.map((d) => `textureLod( shadowMap, vec3( shadowCoord.xy + turned * ${d} * radius, shadowCoord.z ), 0.0 )`).join(' + ')} ) * 0.2;\n\t\t\t\t}`],
  [/for \( int i = 0; i < 5; i \+\+ \) \{\s*vec2 offset = vogelDiskSample\( i, 5, phi \);/, `${TURN}\n\t\t\tvec2 disk[ 5 ] = vec2[]( ${disk.join()} );\n\t\t\tfor ( int i = 0; i < 5; i ++ ) {\n\t\t\t\tvec2 offset = turned * disk[ i ];`],
  ['shadow += texture( shadowMap, vec4( direction, dp ) );', 'shadow += textureGrad( shadowMap, vec4( direction, dp ), vec3( 0.0 ), vec3( 0.0 ) );']);
