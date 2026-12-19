import '../build.mjs'
import {server} from '../serve.mjs'
process.argv[2]='http://127.0.0.1:'+(process.env.PORT||4179)+'/monai-wave-bench/'
try{await import('./browser.mjs')} finally{server.close()}
