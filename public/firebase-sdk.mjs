// Only the public, pinned SDK modules are fetched. Keep the version equal to package.json's Firebase dependency used by Rules tests.
export const firebaseSdkVersion='13.4.0';
export const firebaseSdkBase='https://www.gstatic.com/firebasejs/'+firebaseSdkVersion+'/';
export function loadFirebaseSdk(){
 return Promise.all(['firebase-app.js','firebase-auth.js','firebase-firestore.js'].map(file=>import(firebaseSdkBase+file)));
}
