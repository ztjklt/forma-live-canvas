import { systems, styleId } from './visualSystem.js'

// A downloaded built-in package has a portable, parameter-based id after
// import. Preserve its exact stage geometry as well as its token values.
const aliases = new Map(Object.entries(systems).map(([key, pack]) => [styleId(pack), key]))
export const nativeTheme = (id) => aliases.get(id) ?? id
