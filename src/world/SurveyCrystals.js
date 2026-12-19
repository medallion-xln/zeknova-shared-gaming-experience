import * as T from '../../assets/vendor/three.module.min.js';

// Each triangular face has a dark bevel and a bright inset. The color of the
// resource still comes from its own material. All faces share one draw.
export function surveyCrystal() {
  const shape = new T.OctahedronGeometry(.56);
  shape.scale(.81,1.16,.81);
  const vertices = [], colors = [];
  const triangle = (a,b,c,value) => {
    for (const point of [a,b,c]) {
      vertices.push(point.x,point.y,point.z);
      colors.push(value,value,value);
    }
  };
  const source = shape.attributes.position;
  for (let i=0; i<source.count; i+=3) {
    const face = [0,1,2].map(j=>new T.Vector3().fromBufferAttribute(source,i+j));
    const center = face[0].clone().add(face[1]).add(face[2]).multiplyScalar(1/3);
    const band = (outside,inside,value) => {
      const outer=face.map(p=>center.clone().lerp(p,outside));
      const inner=face.map(p=>center.clone().lerp(p,inside));
      for (let j=0; j<3; j++) {
        const k=(j+1)%3;
        triangle(outer[j],outer[k],inner[j],value);
        triangle(inner[j],outer[k],inner[k],value);
      }
      return inner;
    };
    band(1,.9,.07);
    band(.9,.81,2.5);
    band(.81,.32,.36);
    const middle=band(.32,.24,.08);
    triangle(...middle,3.1);
  }
  shape.dispose();
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  return geometry;
}
