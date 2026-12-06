import sharedConnectDB from '../../src/lib/connectDB.js';

const connectDB = async () => {
  try {
    return await sharedConnectDB();
  } catch (error) {
    console.error(`Error: ${error.message}`);
  }
};

export default connectDB;
