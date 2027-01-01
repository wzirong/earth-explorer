// 广场里的小人: 用椭球和圆柱拼成的三维人偶, 手脚会动。一个人五件: 身体 (连头和帽子)、两只胳膊、两条腿
const { Cesium } = window;
const { Cartesian3, Matrix3, Matrix4 } = Cesium;

// 以身高为 1。x 朝右, y 朝前, z 朝上
const SHOULDER = 0.53, HIP = 0.25;
const PARTS = { body: [0, 0, 0], leftArm: [-0.145, 0, SHOULDER], rightArm: [0.145, 0, SHOULDER], leftLeg: [-0.075, 0, HIP], rightLeg: [0.075, 0, HIP] };
const DARK = '#22262e', WHITE = '#ffffff', GOLD = '#ffcf4a';

const ball = (x, y, z, rx, ry, rz, css) => ({ at: [x, y, z], css, geometry: new Cesium.EllipsoidGeometry({ radii: new Cartesian3(rx, ry, rz), stackPartitions: 16, slicePartitions: 20, vertexFormat: Cesium.VertexFormat.POSITION_AND_NORMAL }) });
const tube = (x, y, z, length, top, bottom, css) => ({ at: [x, y, z], css, geometry: new Cesium.CylinderGeometry({ length, topRadius: top, bottomRadius: bottom, slices: 20, vertexFormat: Cesium.VertexFormat.POSITION_AND_NORMAL }) });

const hats = {
  none: () => [ball(0, -0.03, 0.845, 0.172, 0.16, 0.13, DARK)],
  cap: (outfit) => [ball(0, -0.01, 0.855, 0.178, 0.17, 0.115, outfit), ball(0, 0.17, 0.85, 0.11, 0.09, 0.014, outfit)],
  crown: () => [ball(0, -0.03, 0.83, 0.17, 0.155, 0.12, DARK), tube(0, 0, 0.965, 0.07, 0.125, 0.105, GOLD),
    ...Array.from({ length: 6 }, (_, i) => tube(0.112 * Math.cos(i * Math.PI / 3), 0.112 * Math.sin(i * Math.PI / 3), 1.03, 0.07, 0, 0.03, GOLD))],
  cat: () => [ball(0, -0.03, 0.845, 0.172, 0.16, 0.13, DARK), tube(-0.1, 0, 0.985, 0.13, 0, 0.055, DARK), tube(0.1, 0, 0.985, 0.13, 0, 0.055, DARK)],
  antenna: (outfit) => [ball(0, -0.02, 0.85, 0.174, 0.165, 0.115, WHITE), tube(0, 0, 1.0, 0.12, 0.01, 0.01, DARK), ball(0, 0, 1.075, 0.035, 0.035, 0.035, outfit)],
};

const shapes = {
  body: ({ outfit, skin, hat }) => [
    ball(0, 0, 0.42, 0.135, 0.105, 0.2, outfit), ball(0, 0, 0.77, 0.165, 0.155, 0.165, skin),
    ball(-0.058, 0.143, 0.785, 0.02, 0.014, 0.03, DARK), ball(0.058, 0.143, 0.785, 0.02, 0.014, 0.03, DARK),
    ...hats[hat](outfit),
  ],
  leftArm: ({ outfit, skin }) => [ball(0, 0, -0.09, 0.042, 0.042, 0.12, outfit), ball(0, 0, -0.215, 0.038, 0.038, 0.038, skin)],
  leftLeg: () => [ball(0, 0, -0.1, 0.055, 0.055, 0.14, '#39455a'), ball(0, 0.025, -0.22, 0.055, 0.082, 0.034, WHITE)],
};
shapes.rightArm = shapes.leftArm;
shapes.rightLeg = shapes.leftLeg;

// 自己打光: 不随昼夜变暗, 脸总看得清
const paint = () => new Cesium.PerInstanceColorAppearance({
  closed: true, translucent: false,
  fragmentShaderSource: `
    in vec3 v_positionEC; in vec3 v_normalEC; in vec4 v_color;
    void main() {
      vec3 normal = normalize(v_normalEC);
      float light = 0.74 + 0.4 * max(0.0, dot(normal, normalize(vec3(-0.35, 0.75, 0.55))));
      float rim = pow(1.0 - abs(dot(normal, normalize(-v_positionEC))), 3.0);
      out_FragColor = vec4(v_color.rgb * light + rim * 0.16, 1.0);
    }`,
});

const turnX = new Matrix3(), turnY = new Matrix3(), turnZ = new Matrix3(), offset = new Cartesian3(), local = new Matrix4();

export class Avatar {
  constructor(scene, look, owner) {
    Object.assign(this, { scene, owner, parts: {}, frame: new Matrix4() });
    this.dress(look);
  }

  dress(look) {
    const key = JSON.stringify(look);
    if (key === this.look) return;
    this.look = key;
    this.#clear();
    const appearance = paint();
    for (const name of Object.keys(PARTS)) {
      this.parts[name] = this.scene.primitives.add(new Cesium.Primitive({
        asynchronous: false, appearance, show: false,
        geometryInstances: shapes[name](look).map(({ geometry, at, css }) => new Cesium.GeometryInstance({
          geometry, id: { avatar: this.owner }, modelMatrix: Matrix4.fromTranslation(Cartesian3.fromArray(at)),
          attributes: { color: Cesium.ColorGeometryInstanceAttribute.fromColor(Cesium.Color.fromCssColorString(css)) },
        })),
      }));
    }
  }

  #clear() {
    for (const part of Object.values(this.parts)) this.scene.primitives.remove(part);
    this.parts = {};
  }

  hide() { for (const part of Object.values(this.parts)) part.show = false; }
  remove() { this.#clear(); }

  /** position: 脚下; size: 身高 (米); stride: 迈步到哪了 (弧度), 站着是 null; emote: { name, age 秒 } */
  pose({ position, heading, size, stride, emote }) {
    const swing = stride === null ? 0 : Math.sin(stride) * 0.75;
    const angles = { leftArm: [swing, 0.12], rightArm: [-swing, -0.12], leftLeg: [-swing, 0], rightLeg: [swing, 0] }; // [前后摆, 往外抬]
    let lift = stride === null ? 0 : Math.abs(Math.cos(stride)) * 0.03, spin = 0;
    if (emote) {
      const beat = emote.age * 9;
      if (emote.name === 'wave') angles.rightArm = [0, -2.6 + Math.sin(beat) * 0.35];
      if (emote.name === 'heart') { angles.leftArm = [0, 2.5]; angles.rightArm = [0, -2.5]; }
      if (emote.name === 'jump') { lift = Math.abs(Math.sin(beat / 2)) * 0.45; angles.leftArm = [0, 2.2]; angles.rightArm = [0, -2.2]; }
      if (emote.name === 'dance') {
        spin = Math.sin(beat / 3) * 0.9;
        lift = Math.abs(Math.sin(beat)) * 0.07;
        angles.leftArm = [0, 1.4 + Math.sin(beat)];
        angles.rightArm = [0, -1.4 + Math.sin(beat)];
        angles.leftLeg = [Math.sin(beat) * 0.4, 0];
        angles.rightLeg = [-Math.sin(beat) * 0.4, 0];
      }
    }
    Cesium.Transforms.eastNorthUpToFixedFrame(position, undefined, this.frame);
    Matrix4.multiplyByMatrix3(this.frame, Matrix3.fromRotationZ(-heading + spin, turnZ), this.frame);
    Matrix4.multiplyByUniformScale(this.frame, size, this.frame);
    for (const [name, part] of Object.entries(this.parts)) {
      const [x, y, z] = PARTS[name], [forward, outward] = angles[name] ?? [0, 0];
      Matrix3.multiply(Matrix3.fromRotationY(outward, turnY), Matrix3.fromRotationX(forward, turnX), turnX);
      Matrix4.fromRotationTranslation(turnX, Cartesian3.fromElements(x, y, z + lift, offset), local);
      part.modelMatrix = Matrix4.multiply(this.frame, local, part.modelMatrix === Matrix4.IDENTITY ? new Matrix4() : part.modelMatrix);
      part.show = true;
    }
  }
}
