// Nombre normalizado: lo que decide si dos opciones propias son la misma (casa + comida + esto). Igual que
// `private.own_name_key` en SQL (supabase/migrations/*_own_options_house.sql): sin mayúsculas, tildes (solo las de
// esta tabla) ni espacios de más. Si cambias uno, cambia el otro.
const ACCENTED = 'ÁÀÂÄáàâäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÖóòôöÚÙÛÜúùûüÑñÇç'
const PLAIN = 'AAAAaaaaEEEEeeeeIIIIiiiiOOOOooooUUUUuuuuNnCc'
export const ownNameKey = (name: string): string =>
  [...name.normalize('NFC').trim().replace(/\s+/g, ' ')]
    .map((char) => {
      const at = ACCENTED.indexOf(char)
      return at === -1 ? char : PLAIN[at]
    })
    .join('')
    .toLowerCase()
