import { t } from '@lingui/core/macro';
import { fileStore } from '@/lib/file-store';

/** Pass files for the WebGPU engine that the user added in this browser. */
export interface Shader {
  name: string;
  text: string;
}

const shaders = fileStore<Shader>('aiostreams-web-shaders', 'shaders');

/** In name order, the order they apply in. */
export const readShaders = (): Promise<Shader[]> =>
  shaders.all().then((all) => all.sort((a, b) => a.name.localeCompare(b.name)));

export const shaderNames = () =>
  readShaders().then((all) => all.map((s) => s.name));

export function addShader(name: string, text: string): Promise<string[]> {
  if (/^\s*\/\/!HOOK\s/m.test(text))
    return Promise.reject(
      new Error(
        t`This is a GLSL shader. Convert it to a .wgsl pass file first.`
      )
    );
  if (!/^\s*\/\/!\s*shape\s*:/m.test(text))
    return Promise.reject(new Error(t`This isn't a .wgsl pass file.`));
  return shaders
    .change((store) => store.put({ name, text } satisfies Shader))
    .then(shaderNames);
}

export const removeShader = (name: string): Promise<string[]> =>
  shaders.change((store) => store.delete(name)).then(shaderNames);

export const onShadersChange = shaders.onChange;
