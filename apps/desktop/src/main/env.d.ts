/// <reference types="electron-vite/node" />
/// <reference types="vite/client" />

declare module 'unbzip2-stream' {
  const unbzip2: () => NodeJS.ReadWriteStream
  export default unbzip2
}
