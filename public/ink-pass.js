import * as THREE from './vendor/three.module.js';

export function createInkPass(renderer, stencilBuffer = false) {
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: renderer.extensions.has('EXT_color_buffer_float') ? THREE.HalfFloatType : THREE.UnsignedByteType,
    stencilBuffer,
    depthTexture: stencilBuffer
      ? new THREE.DepthTexture(1, 1, THREE.UnsignedInt248Type, undefined, undefined, undefined, undefined, undefined, undefined, THREE.DepthStencilFormat)
      : new THREE.DepthTexture(1, 1, THREE.UnsignedIntType)
  });
  const geometry = new THREE.PlaneGeometry(2, 2);
  const material = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      paint: { value: target.texture },
      depth: { value: target.depthTexture },
      pixel: { value: new THREE.Vector2(1, 1) },
      orthographic: { value: false },
      nearPlane: { value: .1 },
      farPlane: { value: 280 }
    },
    vertexShader: `
      varying vec2 uvAt;
      void main() {
        uvAt = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 uvAt;
      uniform sampler2D paint;
      uniform sampler2D depth;
      uniform vec2 pixel;
      uniform bool orthographic;
      uniform float nearPlane;
      uniform float farPlane;

      float distanceAt(vec2 uv) {
        float z = texture2D(depth, uv).r;
        if (orthographic) return mix(nearPlane, farPlane, z);
        return nearPlane * farPlane / (farPlane - z * (farPlane - nearPlane));
      }
      float lightOf(vec3 color) {
        return dot(color, vec3(.2126, .7152, .0722));
      }

      void main() {
        vec2 x = vec2(pixel.x, 0.0);
        vec2 y = vec2(0.0, pixel.y);
        vec3 color = texture2D(paint, uvAt).rgb;
        float centerDepth = distanceAt(uvAt);
        float twiceCenterDepth = 2.0 * centerDepth;
        float depthDelta = max(
          abs(distanceAt(uvAt + x) + distanceAt(uvAt - x) - twiceCenterDepth),
          abs(distanceAt(uvAt + y) + distanceAt(uvAt - y) - twiceCenterDepth)
        ) / max(1.0, centerDepth);
        float colorDelta = max(
          length(texture2D(paint, uvAt + x).rgb - texture2D(paint, uvAt - x).rgb),
          length(texture2D(paint, uvAt + y).rgb - texture2D(paint, uvAt - y).rgb)
        );
        float depthLine = smoothstep(.018, .055, depthDelta);
        float colorLine = smoothstep(.19, .44, colorDelta) * .46;
        float edge = max(depthLine, colorLine);
        float lit = smoothstep(.23, .31, lightOf(color));
        vec3 shade = color * vec3(.77, .87, 1.05);
        vec3 wash = color * vec3(1.10, 1.015, .89);
        vec3 result = mix(shade, wash, lit);
        // Keep the glow on lamps and coloured glass legible.
        float inkStrength = mix(.43, .21, smoothstep(.8, 1.8, lightOf(color)));
        gl_FragColor = vec4(mix(result, result * vec3(.42, .36, .32), edge * inkStrength), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
  const sheet = new THREE.Mesh(geometry, material);
  sheet.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(sheet);
  const camera = new THREE.Camera();
  const size = new THREE.Vector2();
  let checkShader = true;
  let shaderFailed = false;
  return {
    resize() {
      renderer.getDrawingBufferSize(size);
      target.setSize(size.x, size.y);
      material.uniforms.pixel.value.set(1.1 / size.x, 1.1 / size.y);
      checkShader = true;
    },
    render(world, view) {
      if (shaderFailed) return false;
      material.uniforms.orthographic.value = Boolean(view.isOrthographicCamera);
      material.uniforms.nearPlane.value = view.near;
      material.uniforms.farPlane.value = view.far;
      renderer.setRenderTarget(target);
      renderer.render(world, view);
      renderer.setRenderTarget(null);
      if (checkShader) {
        checkShader = false;
        const previousHandler = renderer.debug.onShaderError;
        renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
          shaderFailed = true;
          if (previousHandler) previousHandler(gl, program, vertex, fragment);
          else console.warn('Ink shader unavailable; drawing the scene directly.', gl.getProgramInfoLog(program));
        };
        try {
          renderer.render(scene, camera);
        } finally {
          renderer.debug.onShaderError = previousHandler;
        }
      } else {
        renderer.render(scene, camera);
      }
      return !shaderFailed;
    },
    dispose() {
      target.dispose();
      geometry.dispose();
      material.dispose();
    }
  };
}
