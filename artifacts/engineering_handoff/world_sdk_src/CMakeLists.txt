cmake_minimum_required(VERSION 3.20)
project(BlackwingOriginalWorldSDK LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_library(BlackwingOriginalWorldSDK SHARED
  src/blackwing_world_sdk.cpp
)
target_include_directories(BlackwingOriginalWorldSDK PUBLIC include)

add_executable(blackwing_world_sdk_tests
  tests/blackwing_world_sdk_tests.cpp
)
target_link_libraries(blackwing_world_sdk_tests PRIVATE BlackwingOriginalWorldSDK)

enable_testing()
add_test(NAME BlackwingWorldSdkTests COMMAND blackwing_world_sdk_tests)
