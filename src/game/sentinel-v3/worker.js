import { reviewUtilities } from './Utilities.js';

self.onmessage = ({data:{request,survey}})=>{
  try {
    self.postMessage({request,review:reviewUtilities(survey)});
  } catch {
    self.postMessage({request,review:null});
  }
};
