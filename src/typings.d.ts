// The build gives an imported SVG file as text (`loader` in angular.json).
declare module '*.svg' {
  const content: string;
  export default content;
}
