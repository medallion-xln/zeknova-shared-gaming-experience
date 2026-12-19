declare module "../../../assets/vendor/GLTFLoader.js" {
  export class GLTFLoader {
    [key: string]: any;
    load(...args: any[]): any;
    parse(...args: any[]): any;
    setKTX2Loader(...args: any[]): any;
    setMeshoptDecoder(...args: any[]): any;
  }
}

declare module "../../../assets/vendor/KTX2Loader.bundle.js" {
  export class KTX2Loader {
    [key: string]: any;
    setTranscoderPath(...args: any[]): any;
    detectSupport(...args: any[]): any;
    dispose(): void;
  }
}

declare module "../../../assets/vendor/meshopt_decoder.module.js" {
  export const MeshoptDecoder: any;
}

declare module "../../../assets/vendor/SkeletonUtils.js" {
  export function clone(source: any): any;
}

declare module "../../../assets/vendor/BufferGeometryUtils.js" {
  export const mergeGeometries: (...args: any[]) => any;
  export const mergeVertices: (...args: any[]) => any;
}

declare module "../../../assets/vendor/three.module.min.js" {
  const THREE: any;
  export default THREE;
  export const WebGLRenderer: any;
  export const LoadingManager: any;
  export const DefaultLoadingManager: any;
  export const Cache: any;
}
