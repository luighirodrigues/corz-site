"use client";

import { useEffect, useRef } from "react";

/**
 * Luz da marca em movimento, como um tecido ao vento, só que lento.
 *
 * Um shader calcula a superfície de um tecido preso numa borda, com
 * ondas que viajam na direção do vento, e ilumina cada ponto pela
 * inclinação da dobra: as cristas pegam brilho de seda, os vales
 * ficam no escuro. A cor de base é sempre o tom mais
 * escuro do brandbook (#07062C, com #0C0A41 no rodapé da área); as
 * dobras acendem em #313360 e só as cristas chegam a #3F39BD, com um
 * fio raro de #6993E3. A luz fica concentrada numa região por
 * variação (como os quatro gradientes da pasta da marca), então o
 * escuro domina a seção.
 *
 * Desenha em meia resolução, a no máximo 30 quadros por segundo, e
 * para quando a seção sai da tela. Sem WebGL, fica o gradiente em CSS
 * que já está por baixo.
 */

type Variante = 1 | 2 | 3 | 4;

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAG = `
precision mediump float;
uniform vec2 r;
uniform float t;
uniform vec2 foco;
uniform float diag;
uniform float ang;
uniform float foto;

// Ruído suave para as deformações orgânicas.
float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hs(i), hs(i + vec2(1.0, 0.0)), u.x), mix(hs(i + vec2(0.0, 1.0)), hs(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fb(vec2 p){ return 0.6 * vn(p) + 0.3 * vn(p * 2.1 + 3.7) + 0.1 * vn(p * 4.3 + 9.1); }

// Superfície de tecido: ondas que viajam na direção do vento, presas
// na borda de onde o vento vem (como uma flâmula), com amplitude que
// cresce em direção à ponta solta.
float H(vec2 p, float s){
  float x = p.x, y = p.y;
  float solta = 0.35 + 0.65 * smoothstep(-0.2, 1.8, x);
  float h = 0.60 * sin(x * 1.6 - s * 0.8 + y * 0.9 + 0.4 * sin(y * 1.3 + s * 0.3))
          + 0.32 * sin(x * 2.7 - s * 1.1 - y * 0.8 + 1.3)
          + 0.08 * sin(x * 4.6 - s * 1.5 + y * 1.6 + 0.7);
  return h * solta;
}

void main(){
  vec2 uv = gl_FragCoord.xy / r;
  vec2 p = vec2(uv.x * r.x / r.y, uv.y);
  float ca = cos(ang), sa = sin(ang);
  p = mat2(ca, -sa, sa, ca) * (p - vec2(0.0, 0.5)) * 1.45;
  float s = t * 0.24;

  // Deformações orgânicas: o tecido é torcido por um campo lento e
  // por curvas largas que correm ao longo dele, como uma corda sendo
  // dobrada. Mudam de forma o tempo todo, sem padrão repetido.
  vec2 g = vec2(fb(p * 0.45 + vec2(0.0, s * 0.18)), fb(p * 0.45 + vec2(4.3, 1.7) - s * 0.15)) - 0.5;
  p += g * 1.6;
  float curva = sin(p.x * 0.7 + s * 0.45 + 1.4 * fb(p * 0.3 + s * 0.08));
  p.y += curva * (0.45 + 0.35 * sin(s * 0.21 + p.x * 0.25));
  p.x += 0.25 * sin(p.y * 1.1 - s * 0.33);

  float e = 0.012;
  float hx = (H(p + vec2(e, 0.0), s) - H(p - vec2(e, 0.0), s)) / (2.0 * e);
  float hy = (H(p + vec2(0.0, e), s) - H(p - vec2(0.0, e), s)) / (2.0 * e);
  vec3 nrm = normalize(vec3(-hx * 1.9, -hy * 1.9, 1.0));

  vec3 L = normalize(vec3(0.55, 0.65, 0.55));
  float difusa = max(dot(nrm, L), 0.0);
  float brilho = smoothstep(0.38, 0.95, difusa);
  float seda = pow(max(dot(reflect(-L, nrm), vec3(0.0, 0.0, 1.0)), 0.0), 16.0);

  float d = length((uv - foco) * vec2(1.1, 1.0));
  float area = 0.35 + 0.65 * exp(-d * d * 1.2);
  float linha = abs((uv.x + uv.y * 0.85) - 1.0);
  area = mix(area, max(area * 0.75, 0.35 + 0.65 * exp(-linha * linha * 5.0)), diag);

  area *= 1.0 - foto * smoothstep(0.36, 0.56, uv.x);

  vec3 noite   = vec3(0.027, 0.024, 0.173);   // #07062C
  vec3 marinho = vec3(0.047, 0.039, 0.255);   // #0C0A41
  vec3 ardosia = vec3(0.192, 0.200, 0.376);   // #313360
  vec3 azul    = vec3(0.247, 0.224, 0.741);   // #3F39BD
  vec3 sinal   = vec3(0.412, 0.576, 0.890);   // #6993E3

  vec3 c = mix(noite, marinho, (1.0 - uv.y) * 0.45);
  c = mix(c, ardosia, brilho * area * 0.85);
  c = mix(c, azul, pow(brilho, 1.8) * area * 0.8);
  c = mix(c, sinal, seda * area * 0.4);
  gl_FragColor = vec4(c, 1.0);
}`;

const FOCOS: Record<Variante, { foco: [number, number]; diag: number; ang: number }> = {
  1: { foco: [0.18, 0.9], diag: 0, ang: 0.35 },  // luz no alto à esquerda
  2: { foco: [0.55, 1.05], diag: 0, ang: -0.15 },  // arco claro no topo
  3: { foco: [0.15, 0.95], diag: 1, ang: 0.7 },  // feixe diagonal
  4: { foco: [0.0, 0.55], diag: 0, ang: 0.0 },    // halo lateral
};

export default function LuzMarca({ variante = 1, foto = false }: { variante?: Variante; foto?: boolean }) {
  const tela = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = tela.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl", { antialias: false, premultipliedAlpha: false });
    if (!gl) return;

    const compila = (tipo: number, src: string) => {
      const sh = gl.createShader(tipo)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      return sh;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compila(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compila(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const uR = gl.getUniformLocation(prog, "r");
    const uT = gl.getUniformLocation(prog, "t");
    const cfg = FOCOS[variante];
    gl.uniform2f(gl.getUniformLocation(prog, "foco"), cfg.foco[0], cfg.foco[1]);
    gl.uniform1f(gl.getUniformLocation(prog, "diag"), cfg.diag);
    gl.uniform1f(gl.getUniformLocation(prog, "ang"), cfg.ang);
    gl.uniform1f(gl.getUniformLocation(prog, "foto"), foto ? 1 : 0);

    const ajusta = () => {
      const escala = 0.5;
      const w = Math.max(1, Math.round(canvas.clientWidth * escala));
      const h = Math.max(1, Math.round(canvas.clientHeight * escala));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
      gl.uniform2f(uR, w, h);
    };
    ajusta();
    const ro = new ResizeObserver(ajusta);
    ro.observe(canvas);

    const lento = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0.35 : 1;
    const inicio = performance.now() - variante * 9000;
    let visivel = true;
    let quadro = 0;
    let ultimo = 0;

    const desenha = (agora: number) => {
      quadro = requestAnimationFrame(desenha);
      if (!visivel || agora - ultimo < 33) return;
      ultimo = agora;
      gl.uniform1f(uT, ((agora - inicio) / 1000) * lento);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      canvas.dataset.pronto = "sim";
    };
    quadro = requestAnimationFrame(desenha);

    const io = new IntersectionObserver(([e]) => { visivel = e.isIntersecting; });
    io.observe(canvas);

    return () => {
      cancelAnimationFrame(quadro);
      ro.disconnect();
      io.disconnect();
    };
  }, [variante, foto]);

  return <canvas ref={tela} aria-hidden className="luz-marca" />;
}
